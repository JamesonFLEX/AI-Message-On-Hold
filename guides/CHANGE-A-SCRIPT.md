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

## The four scripts
| Script | When callers hear it | If it is empty |
|---|---|---|
| Greeting and specials | The call is answered. Susan opens with it, then says she is the virtual assistant | A plain greeting |
| On hold | Waiting for a person, or put on hold by staff. Repeats with your music | Music only |
| After hours | Any call outside the store hours | A plain "we are closed" message |
| Holiday | All day on the holiday dates | The after hours script |

Set the days, times and holiday dates under **Hours and holidays** in the store. Each call checks the store's own clock, so nobody has to switch anything. A caller already on the line at closing time is not cut off.

One holiday script covers every holiday date. Change its words before each holiday if they need to be different.

After the after hours or holiday script, the call ends. To let Susan talk to those callers instead, open Setup, Phone setup, and change **When closed**.

## Putting someone on hold
| Staff answer on | To hold | To go back |
|---|---|---|
| The store's regular phone | Press star twice (**) | Press 1 |
| The app | Tap Hold | Tap Resume |

**The hold button on a regular phone does not play your script.** The phone company never tells us that button was pressed. Teach staff to press ** instead. A sticker on the phone helps. The store hears a reminder every 20 seconds, and the customer comes back by themselves after 10 minutes.

## More than one voice
Put your voices in `.env` on the server, like `ELEVENLABS_VOICES=Susan:voiceid,Robert:voiceid`. A **Voice** choice then appears in each business under Contact and notes. Only use the voice of someone who agreed to it in writing.
