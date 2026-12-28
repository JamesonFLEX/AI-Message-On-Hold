#!/usr/bin/env bash
# Fills pbx/etc templates from environment variables. Usage: render.sh <output etc dir>
set -euo pipefail
out=$1; src="$(cd "$(dirname "$0")" && pwd)/etc"; mkdir -p "$out" "$PBX_GEN_DIR" "$MOH_DIR/default" "${AST_VARLIB:-/var/lib/asterisk}/keys"
: "${AMI_SECRET:?set AMI_SECRET}"; [[ ${#AMI_SECRET} -ge 24 ]] || { echo "AMI_SECRET must be at least 24 characters" >&2; exit 1; }
CARRIER_PROTO=${CARRIER_PROTO:-tls}; export CARRIER_PROTO
nl=$'\n'
# A bare semicolon starts a comment in Asterisk config, so escape it.
esc() { local v=${1//\\;/;}; printf '%s' "${v//;/\\;}"; }
if [[ $CARRIER_PROTO == tls ]]; then
  CARRIER_TLS="cert_file = ${TLS_CERT:?}${nl}priv_key_file = ${TLS_KEY:?}${nl}method = tlsv1_2${nl}verify_server = yes${nl}ca_list_file = /etc/ssl/certs/ca-certificates.crt"; CARRIER_MEDIA_ENC=sdes
else CARRIER_TLS="; TLS disabled: test lab only"; CARRIER_MEDIA_ENC=no; fi
EXTERNAL=""; [[ -n ${PUBLIC_IP:-} ]] && EXTERNAL="external_media_address = $PUBLIC_IP${nl}external_signaling_address = $PUBLIC_IP${nl}local_net = 10.0.0.0/8${nl}local_net = 172.16.0.0/12${nl}local_net = 192.168.0.0/16"
STUN=""; [[ -n ${PUBLIC_IP:-} && -n ${PRIVATE_IP:-} && $PUBLIC_IP != "$PRIVATE_IP" ]] && STUN="[ice_host_candidates]${nl}$PRIVATE_IP => $PUBLIC_IP"
AI_GATEWAY=""; [[ -n ${AI_SIP_URI:-} ]] && AI_GATEWAY="[ai-gateway]${nl}type = endpoint${nl}transport = transport-carrier${nl}context = from-ai${nl}aors = ai-gateway${nl}disallow = all${nl}allow = ulaw${nl}direct_media = no${nl}media_encryption = ${AI_MEDIA_ENC:-$CARRIER_MEDIA_ENC}${nl}allow_transfer = yes${nl}rtp_timeout = 15${nl}[ai-gateway]${nl}type = aor${nl}contact = $(esc "$AI_SIP_URI")"
# Calls to a store's regular phone go out through the carrier, which asks for this sign-in.
CARRIER_AUTH=""; [[ -n ${CARRIER_USER:-} && -n ${CARRIER_PASS:-} ]] && CARRIER_AUTH="outbound_auth = carrier-auth${nl}[carrier-auth]${nl}type = auth${nl}auth_type = userpass${nl}username = $(esc "$CARRIER_USER")${nl}password = $(esc "$CARRIER_PASS")"
for f in "$src"/*.conf; do
  t=$(<"$f")
  rep() { t=${t//"@$1@"/$2}; }
  rep ETC "$out"; rep MODDIR "${AST_MODDIR:-/usr/lib/asterisk/modules}"; rep VARLIB "${AST_VARLIB:-/var/lib/asterisk}"; rep DATADIR "${AST_DATADIR:-/var/lib/asterisk}"
  rep SPOOL "${AST_SPOOL:-/var/spool/asterisk}"; rep RUN "${AST_RUN:-/var/run/asterisk}"; rep LOG "${AST_LOG:-/var/log/asterisk}"
  rep GEN "$PBX_GEN_DIR"; rep PROMPTS "$PROMPT_DIR"; rep MOH "$MOH_DIR"; rep VM "$VOICEMAIL_DIR"; rep MAXCALLS "${MAX_CALLS:-100}"
  rep CARRIER_PROTO "$CARRIER_PROTO"; rep CARRIER_PORT "${CARRIER_PORT:-5061}"; rep CARRIER_TLS "$CARRIER_TLS"; rep CARRIER_MEDIA_ENC "$CARRIER_MEDIA_ENC"
  rep CARRIER_CONTACT "$(esc "${CARRIER_CONTACT:-sip:sip.telnyx.com:5061;transport=tls}")"; rep CARRIER_MATCH "${CARRIER_MATCH:-192.76.120.10,64.16.250.10}"
  rep CARRIER_AUTH "$CARRIER_AUTH"; rep EXTERNAL_WS "$EXTERNAL"; rep EXTERNAL "$EXTERNAL"; rep STUN "$STUN"; rep AI_GATEWAY "$AI_GATEWAY"
  rep AMI_USER "${AMI_USER:-aimoh}"; rep AMI_SECRET "$AMI_SECRET"; rep AMI_PORT "${AMI_PORT:-5038}"; rep WS_PORT "${AST_WS_PORT:-8088}"
  rep AI_MAX_CALLS "${AI_MAX_CALLS:-6}"; rep RTP_START "${RTP_START:-10000}"; rep RTP_END "${RTP_END:-10999}"
  printf '%s\n' "$t" > "$out/$(basename "$f")"
done
[[ -e $MOH_DIR/default/hold.wav ]] || cp "$(dirname "$src")/default-hold.wav" "$MOH_DIR/default/hold.wav"
chmod 640 "$out"/*.conf
# Asterisk refuses to start if an #include is missing, so create empty files on first boot.
for f in agents queues moh dids tenants; do [[ -e $PBX_GEN_DIR/$f.conf ]] || : > "$PBX_GEN_DIR/$f.conf"; done
