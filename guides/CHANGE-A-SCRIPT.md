# A customer wants their message changed
Before: write the script, send it to a voice talent, wait for the recording, add music, send it to someone else to upload. Now:

1. **Businesses**, tap the business, tap the store.
2. Change the words. They are read exactly as written.
3. **Save**, then pick **Save for this store only** or **Apply to all stores**.

The voice is recorded, your hold music goes behind it, and new callers hear it. Someone already on hold keeps the old message until they hang up.

| Situation | What happens |
|---|---|
| Apply to all | Changes that message at every store in that business, including stores that had their own words. Other businesses are never touched |
| Wrong change | **Undo last change**, for this store or all of them. The last five versions are kept |
| The price in the script changed | Susan's price follows by itself. If the script has several prices and none match, it asks you to fix the price first |
| Who changed what, and when | **History** in the business folder: date, time, person, and the words before and after |
| The store still uses its old hold system | **Download audio** on the store page gives you the finished message with music |
| A person recorded the message | You are asked first, because saving replaces it with the AI voice |

## More than one voice
Put your voices in `.env` on the server, like `ELEVENLABS_VOICES=Susan:voiceid,Robert:voiceid`. A **Voice** choice then appears in each business under Contact and notes. Only use the voice of someone who agreed to it in writing.
