# Connect the website questionnaire to Google (about 10 minutes)

Every project request from freshcoastbaking.com will land as a row in a Google Sheet and as an email to Franz.
No extra services, no cost. Use a Fresh Coast Google account (ideally Franz's or a shared ops account) so the
data stays with the company.

## 1. Make the Sheet
1. Go to sheets.new while signed in to the Fresh Coast Google account.
2. Name it **Fresh Coast – Project requests**.

## 2. Add the script
1. In the Sheet: **Extensions → Apps Script**.
2. Delete what is in `Code.gs` and paste everything from `google/prequal-apps-script.gs` (in this project).
3. Click **Save** (disk icon). Name the project **Project request receiver**.

## 3. Set the two settings
1. In Apps Script, click the gear (**Project Settings**) on the left.
2. Under **Script Properties**, click **Add script property** twice:
   - `SECRET` → a long random string (Claude can generate one; keep it private)
   - `NOTIFY_TO` → `franz@freshcoastbaking.com` (add more addresses with commas)
3. Click **Save script properties**.

## 4. Allow it to run
1. Back in the editor, choose the function **setup** in the dropdown and click **Run**.
2. Google asks for permission: pick the account → **Advanced → Go to Project request receiver** → **Allow**.
   (It asks for Sheets and "send email as you". That is what it needs.)
3. A **Requests** tab appears in the Sheet with column headings.

## 5. Publish it as a web app
1. Click **Deploy → New deployment**. Click the gear next to "Select type" → **Web app**.
2. Description: `website form`. **Execute as: Me**. **Who has access: Anyone**.
   ("Anyone" only means the website can reach it. It refuses anything without the secret.)
3. Click **Deploy** and copy the **Web app URL** (ends in `/exec`).

## 6. Give the URL and secret to the website
Send Claude the Web app URL (the secret too, if Claude didn't make it). Claude sets both on Vercel as:
- `PREQUAL_WEBHOOK_URL` = the `/exec` URL
- `PREQUAL_WEBHOOK_SECRET` = the same secret as step 3

Then Claude sends one test request. You should see a new row and get an email within a minute.

## Later
- Change who gets emails: edit `NOTIFY_TO` in Script Properties. No redeploy needed.
- The **Status** column starts as "New". Change it to Contacted, Quoted, Won or Not a fit as you go.
- If you ever edit the script code: **Deploy → Manage deployments → Edit → New version**. The URL stays the same.
