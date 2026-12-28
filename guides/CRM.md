# Quickbase connection
Needs the phone server running first (GO-LIVE.md). GitHub Pages only hosts the demo and cannot receive webhooks. Quickbase webhooks are reportedly not offered on the Essential plan.

- [ ] In Quickbase, open the table that holds your restaurants: **Settings, Workflow & Permissions, Webhooks, New Webhook**.
- [ ] **When:** record added, and record modified. Add a filter if the table also holds leads, for example Status is Customer.
- [ ] **Endpoint URL:** `https://phones.yourdomain.com/api/crm/restaurants`
- [ ] **HTTP method:** POST. **Message format:** JSON.
- [ ] **Message header:** `Content-Type` = `application/json`, and `Authorization` = `Bearer ` followed by CRM_KEY from the server's `.env`.
- [ ] **Message body:** paste this, then replace each `[Field Name]` with your own field. Keep the names on the left as they are.
```
{
  "external_id": "[Record ID#]",
  "name": "[Company Name]",
  "store_number": "[Store Number]",
  "website": "[Website]",
  "group_tag": "[Brand]",
  "contact_name": "[Contact Name]",
  "contact_phone": "[Phone]",
  "public_phone": "[Number customers call]",
  "staff_phone": "[Phone the team answers]",
  "contact_email": "[Email]",
  "address": "[Address]"
}
```
- [ ] Save, add a test record, and look for its tile in Central Command.

Restaurants already in Quickbase: export that table to CSV, rename the columns to match the left side above, and use **Import a CSV list** once. Include `external_id` with the Record ID#, so later edits in Quickbase update the same tile instead of adding a second one.

# Any other CRM
When a restaurant is added to your CRM, send this and its tile appears in Central Command within a second.

```
POST https://phones.yourdomain.com/api/crm/restaurants
Authorization: Bearer <CRM_KEY from .env>
Content-Type: application/json

{ "external_id": "CRM record ID", "name": "Company name", "store_number": "69", "website": "joespizza.com", "group_tag": "Domino's",
  "contact_name": "", "contact_phone": "", "contact_email": "", "address": "", "timezone": "America/Los_Angeles", "notes": "" }
```
- `external_id` and `name` are required. Sending the same `external_id` again updates that tile and never makes a duplicate.
- New tiles start as **Needs setup**. A person assigns the phone number and turns the line on.
- The CRM can never change a phone number, price, limits or on/off status. Those are ignored on purpose, so a leaked CRM key cannot hijack a line.
- Works from Zapier or Make (Webhooks, POST), or any CRM that supports automation webhooks.
- No CRM? Use **Add a restaurant**, or **Import a CSV list** with those same column names plus `did`.

# Companies with many stores
Add one record per store, with the same company name and each store's own number. A company called Flyers with store number 69 shows as **Flyers store 69** on tiles, calls, orders, alerts and spreadsheets. Stores of one company are grouped by themselves, so one tap in Voiceovers picks all of them.
