#!/usr/bin/env bash
# ZAP's baseline scan of a preview, signed in, from the preview checks (preview.yml). A passive
# scan, which reports every alert. Alerts at FAIL_AT_RISK or above fail the check: 2 is medium,
# since the security headers are in place (NF-SEC-01). ZAP sends the bypass secret and the session
# cookie only to the preview's host, and its report stays on the runner.
#
# Needs PREVIEW_URL, FAIL_AT_RISK, ZAP_AUTH_HEADER and ZAP_AUTH_HEADER_VALUE (Vercel's bypass
# secret), and the sign-in step's apps/web/preview/.auth/state.json.
#
# The image is pinned, but ZAP updates its add-ons as it starts, which keeps its rules current.
# Dependabot can't see an image named in a script, so update the pin by hand.
set -eo pipefail

export ZAP_AUTH_HEADER_SITE="${PREVIEW_URL#https://}"
# The bypass must work, or ZAP would scan Vercel's sign-in page and pass. The header is read from
# stdin, so the secret stays off the command line.
answer=$(printf 'x-vercel-protection-bypass: %s\n' "$ZAP_AUTH_HEADER_VALUE" |
  curl -sS --max-time 20 -o /dev/null -w '%{http_code}' -H @- "$PREVIEW_URL")
if [ "$answer" != "200" ]; then
  echo "::error::The preview didn't answer through Vercel's bypass (HTTP $answer)."
  exit 1
fi
mkdir -m 777 zap
# ZAP scans signed in, with the app's session cookie from the sign-in step. ZAP's own header
# setting carries only the bypass header, so the cookie goes through a replacer rule, which matches
# the preview's whole address and nothing else. The rule is read from a file in ZAP's working
# folder rather than the command line, each cookie value is masked in the log, and the file is
# deleted once the scan ends. ZAP matches the whole address against the pattern; the anchors make
# that plain. Java reads the file as properties, so the pattern uses [.] rather than a backslash.
state=apps/web/preview/.auth/state.json
session='[.cookies[] | select(.name | test("^sb-[a-z]{20}-auth-token([.][0-9]+)?$"))]'
while IFS= read -r value; do
  echo "::add-mask::$value"
done < <(jq -r "$session | .[].value" "$state")
cookie=$(jq -r "$session | map(\"\\(.name)=\\(.value)\") | join(\"; \")" "$state")
if [ -z "$cookie" ]; then
  echo "::error::The sign-in step left no session cookie."
  exit 1
fi
host_pattern=${ZAP_AUTH_HEADER_SITE//./[.]}
(
  umask 022
  {
    echo "replacer.full_list(0).description=The app's session"
    echo "replacer.full_list(0).enabled=true"
    echo "replacer.full_list(0).url=^https://${host_pattern}([/?#].*)?$"
    echo "replacer.full_list(0).matchtype=REQ_HEADER"
    echo "replacer.full_list(0).matchstr=Cookie"
    echo "replacer.full_list(0).regex=false"
    echo "replacer.full_list(0).replacement=$cookie"
    # Signed in, the spider would otherwise submit the app's forms as the test account.
    echo "spider.processform=false"
    echo "spider.postform=false"
  } > zap/session.conf
)
unset cookie
status=0
docker run --rm -v "$PWD/zap:/zap/wrk:rw" -e ZAP_AUTH_HEADER -e ZAP_AUTH_HEADER_VALUE -e ZAP_AUTH_HEADER_SITE \
  ghcr.io/zaproxy/zaproxy:2.17.0@sha256:9624669db72f54d86c4b46a7064518bd9bf79d8c61a4c31befa9923489f328af \
  zap-baseline.py -t "$PREVIEW_URL" -J report.json -I -z "-configfile /zap/wrk/session.conf" || status=$?
rm -f zap/session.conf
if [ ! -s zap/report.json ]; then
  echo "::error::ZAP didn't finish the scan (exit code $status)."
  exit 1
fi
# The report must cover the preview, and nowhere a redirect led.
if ! jq -e --arg host "$ZAP_AUTH_HEADER_SITE" \
    '[.site[]?."@host"] | length > 0 and all(. == $host)' zap/report.json > /dev/null; then
  echo "::error::ZAP's report doesn't cover the preview alone."
  exit 1
fi
{
  echo "### ZAP baseline scan"
  echo
  echo "| Risk (confidence) | Alert | Instances |"
  echo "| --- | --- | --- |"
  jq -r '.site[]?.alerts[]? | "| \(.riskdesc) | \(.alert) | \(.count) |"' zap/report.json
} >> "$GITHUB_STEP_SUMMARY"
# One alert is accepted, and only where every instance is a static file (T14): Cross-Domain
# Misconfiguration [10098], for the Access-Control-Allow-Origin: * Vercel sends with /_next/static/,
# public files fetched without credentials. Anywhere else it fails the check like any other, as it
# does if the report doesn't list every instance.
failing=$(jq --argjson at "$FAIL_AT_RISK" --arg static "^https://${ZAP_AUTH_HEADER_SITE//./[.]}/_next/static/" \
  '[.site[]?.alerts[]? | select((.riskcode | tonumber) >= $at)
    | select(.pluginid != "10098"
        or ((.count | tonumber) != (.instances | length))
        or ([.instances[]?.uri | test($static)] | length == 0 or (all | not)))] | length' zap/report.json)
if [ "$failing" -gt 0 ]; then
  echo "::error::ZAP raised $failing kinds of alert at risk $FAIL_AT_RISK or above. The run's summary lists them."
  exit 1
fi
if [ "$status" -ne 0 ]; then
  echo "::error::ZAP stopped with exit code $status."
  exit 1
fi
echo "ZAP raised no alert at risk $FAIL_AT_RISK or above."
