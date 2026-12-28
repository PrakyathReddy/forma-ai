"""Publish only the Vite runtime files from a clean production build."""
from concurrent.futures import ThreadPoolExecutor
import gzip
import hashlib
import json
from pathlib import Path
import re

import boto3
from botocore.config import Config
from stack import REGION, STACK

DIST = Path(__file__).resolve().parent.parent / "dist"
TYPES = {
    ".wav": "audio/wav", ".mp3": "audio/mpeg", ".mp4": "video/mp4", ".json": "application/json; charset=utf-8",
    ".html": "text/html; charset=utf-8", ".css": "text/css; charset=utf-8",
    ".js": "application/javascript", ".woff2": "font/woff2", ".wasm": "application/wasm",
    ".bin": "application/octet-stream", ".txt": "text/plain; charset=utf-8",
    ".task": "application/octet-stream", ".jpg": "image/jpeg", ".svg": "image/svg+xml",
}
STATIC = {"index.html","privacy.html","pose.task","gesture.task","moves.jpg","strength.jpg","camera-gallery.jpg","forma.svg","forma-guided-workout.mp4"}


def artifacts():
    names = set()
    prompts = set(json.loads((DIST.parent / "hosting/speech/index.json").read_text()).values())
    for path in DIST.rglob("*"):
        if path.is_dir():
            continue
        name = path.relative_to(DIST).as_posix()
        if path.resolve() != path or not (
            name in STATIC or name in {"study3d/LICENSE.txt", "library/LICENSE.txt"}
            or re.fullmatch(r"coaching/(squat|pushup|curl|hinge|press)(\.json|-(en|te|hi)-IN\.mp3)",name)
            or re.fullmatch(r"(study3d|library)/[a-z0-9-]+\.bin", name)
            or re.fullmatch(r"assets/[a-f0-9]{64}-[\w-]+\.wav", name)
            or re.fullmatch(r"assets/[\w-]+\.(js|css|woff2)|wasm/vision_[\w]+\.(wasm|js)", name)
        ):
            raise ValueError("Unexpected static asset " + name)
        if path.suffix == ".wav":
            digest = hashlib.sha256(path.read_bytes()).hexdigest()
            if digest + ".wav" not in prompts or not path.name.startswith(digest + "-"):
                raise ValueError("Unrecognized speech asset")
        names.add(name)
    if not STATIC <= names:
        raise ValueError("Missing Forma files. Prepare assets and run npm run build.")
    return names


def upload(bucket):
    s3 = boto3.client("s3", region_name=REGION, config=Config(
        connect_timeout=15, read_timeout=150, retries={"mode": "standard", "max_attempts": 5}))
    names = artifacts()
    existing = {obj["Key"]:obj["ETag"].strip('"') for obj in s3.list_objects_v2(
        Bucket=bucket, Prefix="site/").get("Contents", [])}
    def put(name):
        file = DIST / name
        key = "site/" + name
        body = file.read_bytes()
        # Serve the large model binaries compressed on the first request.
        encoding = {}
        if file.suffix in {".wasm", ".task", ".bin"} and not name.startswith("library/"):
            body = gzip.compress(body, compresslevel=6, mtime=0)
            encoding["ContentEncoding"] = "gzip"
        # Single-part objects, SSE-S3. ETags are only used for change detection.
        if existing.get(key) == hashlib.md5(body, usedforsecurity=False).hexdigest():
            return
        cache = "public,max-age=31536000,immutable" if name.startswith("assets/") else (
            "no-cache,max-age=0,must-revalidate" if name.endswith(".html") else "public,max-age=3600")
        s3.put_object(Bucket=bucket, Key=key, Body=body, ContentType=TYPES[file.suffix],
                      CacheControl=cache, ChecksumAlgorithm="SHA256", **encoding)
        print("Uploaded", name, flush=True)
        return "/" + name
    with ThreadPoolExecutor(5) as pool:
        changes = list(pool.map(put, sorted(names - {"index.html"})))
    if put("index.html"):
        changes.extend(["/index.html", "/"])
    return [path for path in changes if path]


if __name__ == "__main__":
    stack = boto3.client("cloudformation", region_name=REGION).describe_stacks(StackName=STACK)["Stacks"][0]
    outputs = {item["OutputKey"]:item["OutputValue"] for item in stack["Outputs"]}
    print("Changed", len(upload(outputs["Bucket"])), "paths")
