"""CloudFormation for the standalone Forma site in the Beyond Matter account."""
import os
import re

HOST = "forma.beyondmatter.ai"
STACK = "BeyondMatterForma"
REGION = "us-east-1"
PARAMETER = "/beyondmatter/forma/sarvam"
GATE = "BeyondMatterImagineSpendingGate"


def ref(name):
    return {"Ref": name}


def attr(name, key):
    return {"Fn::GetAtt": [name, key]}


def sub(text):
    return {"Fn::Sub": text}


def resource(name, **props):
    return {"Type": "AWS::" + name, "Properties": props}


def expiring_table():
    return resource(
        "DynamoDB::Table",
        BillingMode="PAY_PER_REQUEST",
        AttributeDefinitions=[dict(AttributeName="bucket", AttributeType="S")],
        KeySchema=[dict(AttributeName="bucket", KeyType="HASH")],
        TimeToLiveSpecification=dict(AttributeName="expires", Enabled=True),
    )


def template(zone, code_key=None, publish=False):
    resources = {
        "Files": resource(
            "S3::Bucket",
            PublicAccessBlockConfiguration=dict(
                BlockPublicAcls=True, BlockPublicPolicy=True,
                IgnorePublicAcls=True, RestrictPublicBuckets=True,
            ),
            OwnershipControls={"Rules": [{"ObjectOwnership": "BucketOwnerEnforced"}]},
        ),
        "Certificate": resource(
            "CertificateManager::Certificate",
            DomainName=HOST, ValidationMethod="DNS",
            DomainValidationOptions=[dict(DomainName=HOST, HostedZoneId=zone)],
        ),
        "Usage": expiring_table(),
    }
    outputs = {"Bucket": {"Value": ref("Files")}}
    if code_key:
        add_delivery(resources, outputs, code_key)
        if publish:
            for kind in ("A", "AAAA"):
                resources["Dns" + kind] = resource(
                    "Route53::RecordSet", HostedZoneId=zone, Name=HOST + ".", Type=kind,
                    AliasTarget=dict(DNSName=attr("Delivery", "DomainName"),
                                     HostedZoneId="Z2FDTNDATAQYW2", EvaluateTargetHealth=False),
                )
    return dict(Resources=resources, Outputs=outputs)


def add_delivery(r, outputs, code_key):
    principal = {"Service": "cloudfront.amazonaws.com"}
    source = sub("arn:aws:cloudfront::${AWS::AccountId}:distribution/${Delivery}")
    fn = STACK + "Api"
    r["Logs"] = resource("Logs::LogGroup", LogGroupName="/aws/lambda/" + fn, RetentionInDays=7)
    statements = [
        dict(Effect="Allow", Action=["logs:CreateLogStream", "logs:PutLogEvents"], Resource=attr("Logs", "Arn")),
        dict(Effect="Allow", Action="ssm:GetParameter",
             Resource=sub("arn:aws:ssm:${AWS::Region}:${AWS::AccountId}:parameter" + PARAMETER)),
        dict(Effect="Allow", Action="cloudfront:DescribeFunction",
             Resource=sub("arn:aws:cloudfront::${AWS::AccountId}:function/" + GATE)),
        dict(Effect="Allow", Action="dynamodb:UpdateItem", Resource=attr("Usage", "Arn")),
    ]
    variables = dict(KEY_PATH=PARAMETER, GATE=GATE, USAGE=ref("Usage"))
    # The streaming worker has no account, voice-agent or workout access.
    r["SpeechLogs"] = resource("Logs::LogGroup", LogGroupName="/aws/lambda/" + STACK + "Speech", RetentionInDays=7)
    r["SpeechRole"] = resource(
        "IAM::Role", AssumeRolePolicyDocument=dict(Version="2012-10-17", Statement=[
            dict(Effect="Allow", Principal={"Service": "lambda.amazonaws.com"}, Action="sts:AssumeRole")]),
        Policies=[dict(PolicyName="FormaSpeech", PolicyDocument=dict(Version="2012-10-17", Statement=[
            dict(statements[0], Resource=attr("SpeechLogs", "Arn")), *statements[1:]]))],
    )
    r["SpeechWorker"] = resource(
        "Lambda::Function", FunctionName=STACK+"Speech", Handler="hosting/stream.handler", Runtime="nodejs24.x",
        MemorySize=512, Timeout=18, Role=attr("SpeechRole", "Arn"),
        Code=dict(S3Bucket=ref("Files"), S3Key=code_key), Environment=dict(Variables=variables.copy()),
    )
    r["SpeechUrl"] = resource("Lambda::Url", TargetFunctionArn=attr("SpeechWorker", "Arn"),
                              InvokeMode="RESPONSE_STREAM", AuthType="AWS_IAM")
    cowork = os.environ.get("SARVAM_COWORK_AGENT_ID", "").strip()
    if cowork:
        if not re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", cowork):
            raise ValueError("Invalid Cowork agent ID")
        variables["SARVAM_COWORK_AGENT_ID"] = cowork
    voice = {name: os.environ.get(name, "").strip() for name in (
        "SARVAM_VOICE_ORG_ID", "SARVAM_VOICE_WORKSPACE_ID", "SARVAM_VOICE_APP_ID")}
    version = os.environ.get("SARVAM_VOICE_VERSION", "").strip()
    if any(voice.values()) or version:
        if not all(re.fullmatch(r"[a-zA-Z0-9_-]{1,128}", x) for x in voice.values()):
            raise ValueError("Configure all three Voice Agent IDs")
        if not re.fullmatch(r"[1-9][0-9]{0,8}", version):
            raise ValueError("Pin a committed Voice Agent version")
        voice_path = "/beyondmatter/forma/voice-agent"
        variables.update(voice, VOICE_KEY_PATH=voice_path, SARVAM_VOICE_VERSION=version)
        statements.append(dict(
            Effect="Allow", Action="ssm:GetParameter",
            Resource=sub("arn:aws:ssm:${AWS::Region}:${AWS::AccountId}:parameter" + voice_path)))
    client = os.environ.get("GOOGLE_WEB_CLIENT_ID", "").strip()
    if client:
        if not re.fullmatch(r"[0-9]+-[A-Za-z0-9_-]+\.apps\.googleusercontent\.com", client):
            raise ValueError("Invalid GOOGLE_WEB_CLIENT_ID")
        r["Sessions"] = expiring_table()
        r["Workouts"] = resource(
            "DynamoDB::Table",
            BillingMode="PAY_PER_REQUEST",
            AttributeDefinitions=[dict(AttributeName="account", AttributeType="S")],
            KeySchema=[dict(AttributeName="account", KeyType="HASH")],
            PointInTimeRecoverySpecification=dict(
                PointInTimeRecoveryEnabled=True, RecoveryPeriodInDays=7),
        )
        r["Workouts"].update(DeletionPolicy="Retain", UpdateReplacePolicy="Retain")
        variables.update(GOOGLE_WEB_CLIENT_ID=client, SESSIONS=ref("Sessions"), WORKOUTS=ref("Workouts"))
        statements.append(dict(
            Effect="Allow", Resource=attr("Workouts", "Arn"),
            Action=["dynamodb:GetItem", "dynamodb:UpdateItem"],
        ))
        statements.append(dict(
            Effect="Allow", Resource=attr("Sessions", "Arn"),
            Action=["dynamodb:GetItem", "dynamodb:PutItem", "dynamodb:DeleteItem", "dynamodb:UpdateItem"],
        ))
    r["Role"] = resource(
        "IAM::Role", AssumeRolePolicyDocument=dict(Version="2012-10-17", Statement=[
            dict(Effect="Allow", Principal={"Service": "lambda.amazonaws.com"}, Action="sts:AssumeRole")]),
        Policies=[dict(PolicyName="FormaApi", PolicyDocument=dict(Version="2012-10-17", Statement=statements))],
    )
    r["Worker"] = resource(
        "Lambda::Function", FunctionName=fn, Handler="hosting/handler.handler", Runtime="nodejs24.x",
        MemorySize=512, Timeout=32, Role=attr("Role", "Arn"),
        Code=dict(S3Bucket=ref("Files"), S3Key=code_key),
        Environment=dict(Variables=variables),
    )
    r["ApiUrl"] = resource("Lambda::Url", TargetFunctionArn=attr("Worker", "Arn"), AuthType="AWS_IAM")
    for action, condition in (("InvokeFunctionUrl", dict(FunctionUrlAuthType="AWS_IAM")),
                              ("InvokeFunction", dict(InvokedViaFunctionUrl=True))):
        r["Speech"+action] = resource("Lambda::Permission", FunctionName=ref("SpeechWorker"),
                             Action="lambda:" + action, Principal="cloudfront.amazonaws.com",
                             SourceArn=source, **condition)
        r[action] = resource("Lambda::Permission", FunctionName=ref("Worker"),
                             Action="lambda:" + action, Principal="cloudfront.amazonaws.com",
                             SourceArn=source, **condition)

    for name, kind in [("StaticAccess", "s3"), ("ApiAccess", "lambda")]:
        r[name] = resource("CloudFront::OriginAccessControl", OriginAccessControlConfig=dict(
            Name=STACK + name, SigningBehavior="always", SigningProtocol="sigv4",
            OriginAccessControlOriginType=kind))
    cookies = dict(CookieBehavior="none")
    paths = "speech-stream|speak|listen|coach|preview|adjust|explain|dictate|voice-agent|document|document[/]status|prepare"
    custom_headers = [dict(Header="Permissions-Policy",
        Value="camera=(self), microphone=(self), geolocation=()", Override=True)]
    script = style = connect = frame = ""
    if client:
        cookies = dict(CookieBehavior="whitelist",
                       Cookies=["__Host-forma-session", "__Host-forma-challenge"])
        paths += "|auth[/](challenge|google|session|logout|sync)"
        custom_headers.append(dict(Header="Cross-Origin-Opener-Policy",
                                   Value="same-origin-allow-popups", Override=True))
        gis = "https://accounts.google.com/gsi/"
        script, style = " " + gis + "client", " " + gis + "style"
        connect, frame = " " + gis, "frame-src " + gis + "; "
    r["Forward"] = resource("CloudFront::OriginRequestPolicy", OriginRequestPolicyConfig=dict(
        Name=STACK + "Api", CookiesConfig=cookies,
        QueryStringsConfig={"QueryStringBehavior": "none"},
        HeadersConfig={"HeaderBehavior": "whitelist", "Headers": [
            # The payload hash is handled by CloudFront signing itself.
            "Content-Type", "Origin", "X-Forma", "X-Forma-IP"
        ]},
    ))
    r["Gate"] = resource("CloudFront::Function", Name=STACK + "Gate", AutoPublish=True,
        FunctionConfig=dict(Comment="Allow only approved Forma API requests", Runtime="cloudfront-js-2.0"),
        FunctionCode="""function handler(event) {
  var req = event.request, h = req.headers;
  if (req.method !== 'POST' || !/^[/]api[/](%s)$/.test(req.uri)
      || h.host.value !== 'forma.beyondmatter.ai'
      || !h.origin || h.origin.value !== 'https://forma.beyondmatter.ai'
      || !h['x-forma'] || h['x-forma'].value !== '1'
      || !h['x-amz-content-sha256'] || !/^[a-f0-9]{64}$/.test(h['x-amz-content-sha256'].value)
      || h['content-encoding'] || Object.keys(req.querystring).length > 0) {
    return {statusCode:403,statusDescription:'Forbidden'};
  }
  h['x-forma-ip'] = {value: event.viewer.ip};
  if (req.uri.indexOf('/api/auth/') !== 0) req.cookies = {};
  return req;
}""" % paths)
    r["Headers"] = resource("CloudFront::ResponseHeadersPolicy", ResponseHeadersPolicyConfig=dict(
        Name=STACK + "Headers",
        SecurityHeadersConfig=dict(
            ContentTypeOptions={"Override": True}, FrameOptions={"FrameOption":"DENY","Override":True},
            ReferrerPolicy={"ReferrerPolicy":"strict-origin-when-cross-origin" if client else "same-origin","Override":True},
            StrictTransportSecurity={"AccessControlMaxAgeSec":31536000, "Override":True},
            ContentSecurityPolicy={"ContentSecurityPolicy":
                f"default-src 'self'; script-src 'self' 'wasm-unsafe-eval' blob:{script}; "
                f"style-src 'self' 'unsafe-inline'{style}; font-src 'self' data:; img-src 'self' data: blob:; "
                f"media-src 'self' blob:; connect-src 'self' blob: wss://apps.sarvam.ai{connect}; {frame}"
                "object-src 'none'; base-uri 'none'; frame-ancestors 'none'", "Override":True},
        ),
        CustomHeadersConfig={"Items":custom_headers},
    ))
    origins = [
        dict(Id="Static", DomainName=attr("Files","RegionalDomainName"), OriginPath="/site",
             OriginAccessControlId=ref("StaticAccess"), S3OriginConfig={"OriginAccessIdentity":""}),
        dict(Id="API", DomainName={"Fn::Select":[2,{"Fn::Split":["/",attr("ApiUrl","FunctionUrl")]}]},
             OriginAccessControlId=ref("ApiAccess"),
             CustomOriginConfig=dict(OriginReadTimeout=35, OriginProtocolPolicy="https-only", OriginSSLProtocols=["TLSv1.2"])),
    ]
    origins.append(dict(origins[1], Id="Speech", DomainName={"Fn::Select":[2,{"Fn::Split":["/",attr("SpeechUrl","FunctionUrl")]}]}))
    static = dict(TargetOriginId="Static", ViewerProtocolPolicy="redirect-to-https", AllowedMethods=["GET","HEAD"],
                  CachePolicyId="658327ea-f89d-4fab-a63d-7e88639e58f6", Compress=True, ResponseHeadersPolicyId=ref("Headers"))
    api = dict(PathPattern="/api/*", TargetOriginId="API", ViewerProtocolPolicy="https-only",
               AllowedMethods=["GET","HEAD","OPTIONS","PUT","PATCH","POST","DELETE"],
               CachePolicyId="4135ea2d-6df8-44a3-9df3-4b5a84be39ad", OriginRequestPolicyId=ref("Forward"),
               ResponseHeadersPolicyId=ref("Headers"),
               FunctionAssociations=[dict(EventType="viewer-request",FunctionARN=attr("Gate","FunctionARN"))])
    r["Delivery"] = resource("CloudFront::Distribution", DistributionConfig=dict(
        Enabled=True, Aliases=[HOST], IPV6Enabled=True, HttpVersion="http2and3", DefaultRootObject="index.html",
        Comment="Forma AI", Origins=origins, DefaultCacheBehavior=static, CacheBehaviors=[dict(api, PathPattern="/api/speech-stream", TargetOriginId="Speech"), api],
        ViewerCertificate=dict(AcmCertificateArn=ref("Certificate"), SslSupportMethod="sni-only",
                               MinimumProtocolVersion="TLSv1.2_2021")))
    r["Grant"] = resource("S3::BucketPolicy", Bucket=ref("Files"), PolicyDocument=dict(
        Version="2012-10-17", Statement=[dict(
            Effect="Allow", Principal=principal, Action="s3:GetObject", Resource=sub("${Files.Arn}/site/*"),
            Condition={"StringEquals":{"AWS:SourceArn":source}})]))
    outputs["Domain"] = {"Value":attr("Delivery","DomainName")}
    outputs["Distribution"] = {"Value":ref("Delivery")}
