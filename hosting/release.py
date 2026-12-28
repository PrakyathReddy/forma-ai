"""Release a tested Forma build to the existing, isolated Beyond Matter stack."""
import argparse
import hashlib
import json
import time
import uuid

import boto3
from botocore.config import Config
from botocore.exceptions import ClientError

from package import bundle
from stack import HOST, REGION, STACK, template
from upload import upload


def release(publish):
    session = boto3.Session(region_name=REGION)
    config = Config(connect_timeout=12, read_timeout=60, retries={"mode":"standard","max_attempts":4})
    cf = session.client("cloudformation", config=config)
    s3 = session.client("s3", config=config)
    stack = cf.describe_stacks(StackName=STACK)["Stacks"][0]
    if stack["StackStatus"] not in ("CREATE_COMPLETE", "UPDATE_COMPLETE", "UPDATE_ROLLBACK_COMPLETE"):
        raise SystemExit("Wait for the last stack operation to finish.")
    current = cf.get_template(StackName=STACK)["TemplateBody"]
    if isinstance(current,str):
        current = json.loads(current)
    old = current["Resources"]
    cert = old["Certificate"]["Properties"]
    if cert["DomainName"] != HOST:
        raise SystemExit("Unexpected stack domain.")
    zone = cert["DomainValidationOptions"][0]["HostedZoneId"]
    outputs = {o["OutputKey"]:o["OutputValue"] for o in stack["Outputs"]}
    bucket = outputs["Bucket"]
    online = "DnsA" in old
    if publish and not online:
        if "Distribution" not in outputs:
            raise SystemExit("Deploy and verify the distribution before publishing DNS.")
        records = session.client("route53", config=config).list_resource_record_sets(
            HostedZoneId=zone, StartRecordName=HOST, StartRecordType="A", MaxItems="1")
        if any(r["Name"].rstrip(".")==HOST for r in records["ResourceRecordSets"]):
            raise SystemExit("The domain already has an unmanaged record. No DNS changes made.")

    archive = bundle()
    key = "private/" + hashlib.sha256(archive).hexdigest() + ".zip"
    proposed = template(zone, key, publish or online)
    deployed_vars = old.get("Worker", {}).get("Properties", {}).get("Environment", {}).get("Variables", {})
    new_vars = proposed["Resources"]["Worker"]["Properties"]["Environment"]["Variables"]
    if ({"SARVAM_COWORK_AGENT_ID", "SARVAM_VOICE_APP_ID"} & deployed_vars.keys()) - new_vars.keys():
        raise SystemExit("Set the deployed Sarvam agent IDs and version before releasing.")
    if ({"Sessions", "Workouts"} & old.keys()) - proposed["Resources"].keys():
        raise SystemExit("Set GOOGLE_WEB_CLIENT_ID to preserve the deployed account tables.")
    if publish and not online and old["Worker"]["Properties"]["Code"]["S3Key"] != key:
        raise SystemExit("Deploy and test the changed API before publishing DNS.")
    if not s3.list_objects_v2(Bucket=bucket, Prefix=key)["KeyCount"]:
        s3.put_object(Bucket=bucket, Key=key, Body=archive, ContentType="application/zip")
    if not online:
        upload(bucket)
    try:
        cf.update_stack(StackName=STACK, TemplateBody=json.dumps(proposed),
                        Capabilities=["CAPABILITY_IAM"])
    except ClientError as error:
        if "No updates are to be performed" not in error.response["Error"]["Message"]:
            raise
    else:
        print("Waiting for the Forma stack",flush=True)
        time.sleep(4)
        cf.get_waiter("stack_update_complete").wait(StackName=STACK,WaiterConfig={"Delay":10,"MaxAttempts":90})
    if online:
        paths = upload(bucket)
        if paths:
            delivery = session.client("cloudfront",config=config)
            dist = outputs["Distribution"]
            data = delivery.create_invalidation(DistributionId=dist,InvalidationBatch={
                "CallerReference":str(uuid.uuid4()),"Paths":{"Quantity":len(paths),"Items":paths}})
            delivery.get_waiter("invalidation_completed").wait(
                DistributionId=dist,Id=data["Invalidation"]["Id"],WaiterConfig={"Delay":10,"MaxAttempts":90})
    print("Release complete. Verify https://" + HOST if publish or online else "Ready for preflight.")


if __name__ == "__main__":
    flags = argparse.ArgumentParser(description=__doc__)
    flags.add_argument("--publish", action="store_true", help="Add A and AAAA aliases after first verification.")
    release(flags.parse_args().publish)
