# Susan: the AI that answers and takes orders

## What a caller gets
1. Susan answers, says who she is, and mentions today's special.
2. She takes the whole order. Prices come from the restaurant's approved menu on our server, never from the AI.
3. She reads it back, takes a name, and asks how they want to pay.
4. **Pay at pickup:** the order lands on the store's screen with a chime, and she gives the order number.
5. **Pay now:** she transfers the call. The employee's phone rings with the finished order already on screen.

If Susan is busy, off, over her minute cap, or loses her connection, the caller goes to the specials message and the team. She never takes card numbers. Orders are pickup only for now.

## What each restaurant needs
- A website. We read its menu, hours and address, and check it again every week.
- Someone to approve what was found, in the Susan tab. New prices wait for approval. The approved version keeps answering until then.
- If the menu is a photo, upload a PDF or paste it in the Susan tab.
- Specials: when you upload a recording, type what it says. Add a price if Susan can sell it.

## Connecting the voice (once, for all restaurants)
One Susan serves every restaurant. Our server tells her which restaurant each call is for.
1. Put the server live first with GO-LIVE.md.
2. In ElevenLabs, create an agent with her voice and the text in `ai/susan-prompt.md`. Set the first message to `{{greeting}}`.
3. Settings, Webhooks, conversation initiation: `https://<your server>/api/ai/start`, with header `Authorization: Bearer <AI_WEBHOOK_KEY from .env>` stored as a secret. Turn on "Fetch initiation client data" in the agent's Security tab.
4. Add the `order` tool described in `ai/order-tool.json`. Fill `call_id` from the dynamic variable `system__call_sid`.
5. Add "Transfer to number", type SIP REFER, destination `sip:staff@<your server>`.
6. Telephony, Import number, From SIP trunk. Use one number of yours as the label for this line. Allow only your server's IP address. Media encryption: Required.
7. In `.env` set `AI_SIP_URI=sip:+1XXXXXXXXXX@sip.rtc.elevenlabs.io:5061;transport=tls` and `AI_MAX_CALLS` to your plan's limit, then restart.
8. Test all five paths on one pilot restaurant before turning it on anywhere else: pickup order, transfer to pay, hang up halfway, Susan busy, and a question she can't answer.

## Settings in .env
| Name | Meaning |
|---|---|
| AI_SIP_URI | Where Susan answers. Empty means off |
| AI_WEBHOOK_KEY | Secret shared with the voice provider. setup.sh creates it |
| AI_MAX_CALLS | How many people Susan can talk to at once, across all restaurants |
| AI_MEDIA_ENC | sdes (encrypted) or no. Defaults to the carrier setting |
| LLM_URL, LLM_KEY, LLM_MODEL | Optional AI help for reading messy menus. It may only use text found on the site |
