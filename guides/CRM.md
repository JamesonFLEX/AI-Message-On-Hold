# CRM connection
When a restaurant is added to your CRM, send this and its tile appears in Central Command within a second.

```
POST https://phones.yourdomain.com/api/crm/restaurants
Authorization: Bearer <CRM_KEY from .env>
Content-Type: application/json

{ "external_id": "CRM record ID", "name": "Restaurant name", "group_tag": "Domino's",
  "contact_name": "", "contact_phone": "", "contact_email": "", "address": "", "timezone": "America/Los_Angeles", "notes": "" }
```
- `external_id` and `name` are required. Sending the same `external_id` again updates that tile and never makes a duplicate.
- New tiles start as **Needs setup**. A person assigns the phone number and turns the line on.
- The CRM can never change a phone number, price, limits or on/off status. Those are ignored on purpose, so a leaked CRM key cannot hijack a line.
- Works from Zapier or Make (Webhooks, POST), or any CRM that supports automation webhooks.
- No CRM? Use **Add a restaurant**, or **Import a CSV list** with those same column names plus `did`.
