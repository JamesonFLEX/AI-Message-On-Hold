# Move your customer list in
The app is the CRM now. Nothing else needs to stay connected.

1. In Quickbase, or any other list, export the table as a **CSV** file.
2. Check the first row. These headings are understood, in any order. Extra columns are ignored.

| What it is | Headings that work |
|---|---|
| Business (needed) | Business, Business Name, Company, Restaurant |
| Store number or name | Store, Store #, Store Number, Location |
| Website (needed once per new business) | Website, Web Site, URL |
| Address | Address, Store Address |
| Contact | Contact Name, Contact Phone, Contact Email |
| Phones | Customer Number, Team Phone |
| Greeting | Greeting, Specials |
| On hold | Script, Hold, On Hold, Hold Message, Current Script |
| After hours | After Hours, Closed Message |
| Holiday | Holiday, Holiday Message |
| Notes | Notes |

3. **Businesses**, **Import a spreadsheet**, choose the file.

- Every row becomes a store inside its business. Businesses are created as needed.
- A script in the file is recorded and put on that store. Stores with the same words share one recording, so it is only made once.
- Running the same file again updates contact details. It never makes doubles and never replaces a script that is already there.
- Hours are not read from the file. Enter them in one store, then **Apply to all** if they match.
- Rows with a problem are skipped and named.

Keep the Quickbase account until you have checked the numbers. Compare the business and store counts on the home screen with your old list.
