"""Assemble the Forma Lambda from an explicit source list and locked runtime dependencies."""
from io import BytesIO
import json
from pathlib import Path
import re
import subprocess
from zipfile import ZIP_DEFLATED, ZipFile, ZipInfo

ROOT = Path(__file__).resolve().parent.parent
SOURCES = (
    "speech-stream.mjs", "hosting/stream.mjs",
    "hosting/access.mjs", "hosting/handler.mjs", "hosting/sessions.mjs", "hosting/workouts.mjs",
    "cowork.mjs", "api.mjs", "coach-voice.mjs", "adjust.mjs", "auth.mjs", "dictate.mjs", "explain.mjs", "document.mjs", "voice-agent.mjs",
    "src/handGuidance.ts", "src/handWelcome.ts",
    "src/liveQuestions.ts", "src/cameraZoom.ts", "src/coachVoices.ts", "src/preparation.ts", "src/cueQuestion.ts", "src/cueExplanations.ts", "src/trainerCopy.ts",
    "weekly.mjs", "src/weekly.ts", "coach.mjs", "preview.mjs", "src/domain.ts", "src/movementProfiles.ts", "src/backup.ts", "src/voiceIntent.ts",
    "src/training.ts", "src/syncData.ts", "src/memory.ts", "src/workout.ts",
)
# Lambda supplies the AWS SDK. Frontend and build dependencies stay local.
RUNTIME = ("express", "jose", "sarvamai", "serverless-http")


def dependencies():
    packages = json.loads((ROOT / "package-lock.json").read_text())["packages"]
    pending = [(Path(), name) for name in RUNTIME]
    seen = set()
    while pending:
        parent, name = pending.pop()
        # Follow Node's nearest installed package, including nested versions.
        for base in (parent, *parent.parents):
            path = base / "node_modules" / name
            if path.as_posix() in packages:
                break
        else:
            raise ValueError(f"Missing locked dependency {name}")
        if path in seen:
            continue
        seen.add(path)
        entry = packages[path.as_posix()]
        folder = ROOT / path
        if (path.is_absolute() or ".." in path.parts or folder.resolve() != folder
                or entry.get("link") or entry.get("dev")):
            raise ValueError(f"Unexpected dependency path {path}")
        if json.loads((folder / "package.json").read_text())["version"] != entry["version"]:
            raise ValueError(f"Run npm ci to install the locked version of {name}")
        pending.extend((path, dep) for dep in entry.get("dependencies", {}))
        for file in folder.rglob("*"):
            parts = file.relative_to(folder).parts
            if any(part.startswith(".") or part in {"node_modules", "tests", "test"} for part in parts):
                continue
            if file.suffix not in {".js", ".mjs", ".cjs", ".json"} and file.stem.lower() != "license":
                continue
            if file.is_file() and file.resolve() == file:
                yield file.relative_to(ROOT).as_posix(), file.read_bytes()


def bundle():
    # Compile only the shared TS modules. No project environment file is loaded.
    script = """
        import { readFileSync } from 'node:fs';
        import { stripTypeScriptTypes } from 'node:module';
        const files = process.argv.slice(1);
        const compiled = files.map(file => [file, stripTypeScriptTypes(readFileSync(file, 'utf8'))]);
        process.stdout.write(JSON.stringify(Object.fromEntries(compiled)));
    """
    typed = [name for name in SOURCES if name.endswith(".ts")]
    compiled = json.loads(subprocess.check_output(
        ["node", "--input-type=module", "-e", script, *typed], cwd=ROOT,
    ))
    files = dict(dependencies())
    for name in SOURCES:
        path = ROOT / name
        if path.resolve() != path:
            raise ValueError(f"Refusing symlink at {name}")
        code = compiled[name] if name in compiled else path.read_text(encoding="utf-8")
        code = re.sub(r"""(from\s+["']\.[^"']*)\.ts(?=["'])""", r"\1.mjs", code)
        files[path.relative_to(ROOT).with_suffix(".mjs").as_posix()] = code.encode()
    # Only the exercise names and mistake index are needed by the guide translator.
    for name in ("public/library/catalog.bin","public/library/LICENSE.txt"):
        path=ROOT / name
        if path.resolve()!=path:
            raise ValueError("Refusing symlink in exercise library")
        files[name]=path.read_bytes()
    index = "hosting/speech/index.json"
    files[index] = (ROOT / index).read_bytes()
    for name in json.loads(files[index]).values():
        path = ROOT / "hosting/speech" / name
        if not re.fullmatch(r"[a-f0-9]{64}\.wav", name) or path.resolve() != path:
            raise ValueError("Unexpected speech asset")
        files["hosting/speech/" + name] = path.read_bytes()
    output = BytesIO()
    with ZipFile(output, "w") as archive:
        for name, data in sorted(files.items()):
            info = ZipInfo(name, (1980, 1, 1, 0, 0, 0))
            info.create_system = 3
            info.external_attr = 0o100644 << 16
            archive.writestr(info, data, compress_type=ZIP_DEFLATED)
    return output.getvalue()
