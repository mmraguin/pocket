# Pocket: setup guide

Use a computer for parts 1 to 4 and your phone for part 5. Do the parts in order.

You need a Google account and a GitHub account. The script for your sheet is `google-sheet/Code.gs` in this repo. The other files are the app.

## 1. Make the Google Sheet

1. Go to sheets.new and name the file Pocket.
2. Click Extensions, then Apps Script. A code window opens.
3. Delete everything in that window.
4. Open `google-sheet/Code.gs`. Copy all of it and paste it into the code window.
5. Click the save icon. Close the code window.
6. Reload your sheet. Wait a few seconds until a Finance App menu appears beside Help.
7. Click Finance App, then 1. Set up tabs.
8. Google asks for permission. Pick your account. If Google says it has not verified the app, click Advanced, then the Go to link, then Allow. The app is your own copy, so Google has never reviewed it.
9. Click Finance App, then 1. Set up tabs again if the tabs did not appear.
10. Click Finance App, then 2. Set passcode. Use at least 12 characters, and don't reuse a bank password.

You now have eight tabs and a separate archive file in your Drive.

## 2. Get a Gemini key

1. Go to aistudio.google.com/apikey and sign in.
2. Create an API key and copy it. Leave billing off to stay on the free tier.
3. Save it in your notes for part 5. You paste it into the app, not the sheet.

You can skip this part and log by hand. Add the key later in More, then Setup.

## 3. Turn on the connection

1. In your sheet, click Extensions, then Apps Script.
2. Click Deploy, then New deployment.
3. Click the gear beside Select type and pick Web app.
4. Set Execute as to Me.
5. Set Who has access to Anyone. The app needs this to reach your sheet. The passcode guards your data.
6. Click Deploy and allow access if Google asks.
7. Copy the Web app URL that ends in `/exec`. Email it to yourself or save it in your notes. Keep it private.

## 4. Turn on the app page

1. On github.com, open the pocket repo, then Settings, then Pages.
2. Under Branch, pick main and / (root). Click Save. The repo must be public.
3. Wait a minute or two and reload the page. GitHub shows your app link.

The repo holds no money data, passcode or key. Never save your `/exec` address or passcode in it.

## 5. Install it on your phone

1. Open the app link in Safari on iPhone or Chrome on Android.
2. Add it to your Home Screen from the Share or browser menu.
3. Open Pocket from the Home Screen icon. Do this before you connect, because an iPhone keeps the icon and the browser separate.
4. Paste the `/exec` address and type your passcode.
5. Paste your Gemini key.
6. Tap Connect. The app tests the key, then stores it in your Google script. Your phone doesn't keep it.

## 6. Start your budget

1. Tap More, then Accounts. Tap a card, then Details, then Edit. Enter the opening balance and its date.
2. For UnionBank Credit, enter what you owed on that date. If you start on Jan 1, enter your purchases from Dec 16 to 31. This assumes you already paid the Dec 31 bill.
3. On Home, tap Add IOU for anything people already owe you. Leave Cash moved on No.
4. In Budget, tap a category, then Edit goal. Set the amount and due day. For yearly expenses, tap More, Goals, New goal and make one goal each.
5. Tap Auto-assign.
6. After each payday, on any day, do a balance check. See Checking your balances below.

## Checking your balances

1. Log anything you spent today.
2. Take one screenshot per bank:
   - Maribank: Home, plus Transaction History filtered to Interest and Rewards
   - GCash: Home
   - UnionBank: Account Details of your savings
   - UnionBank Credit: Account Details, with the credit limit and available credit showing
   - BanKo: Transactions
   - BPI: Accounts, with all your savings accounts showing
   - BDO: the account page
3. In the app, open Accounts, tap Check, then Add screenshots. Pick them all at once.
4. The first time, tap Add for any bank that is not in the app yet.
5. If a bank does not match, say what the difference is, or add its transaction list.
6. Tap Save checks.

Your first check only saves the starting point for interest and cashback. In a new month, add last month's Interest and Rewards screen once.

## When something goes wrong

| You see | Do this |
| --- | --- |
| Could not reach your sheet | Check your internet. Your entries wait on the phone and send later. |
| That address did not answer as your script | Repeat part 3. Check that access says Anyone and the address ends in /exec. |
| That passcode does not match | Set it again from the Finance App menu. In the app, tap the red message at the top of Home and connect again. |
| Google rejected that key | Copy it again from Google AI Studio and paste it in More, then Setup. |
| The script does not know that request | You have an older script. Follow Updating later below. |
| You reached the free Gemini limit | Log by hand and try again later. |

## Editing the sheet directly

- Change any value, then tap Update now in More, then Setup.
- To add a row, leave the id cell blank. The app fills it in.
- Don't rename tabs, column titles or existing IDs. You can change any name in the name column.
- A new column of your own is fine. Put it to the right.

## Updating later

- App: commit and push the changed files. The page updates in a minute or two.
- Script: paste the new `Code.gs` over the old one and save. Click Deploy, then Manage deployments, then the pencil. Set Version to New version and click Deploy. The address stays the same. The script adds any new columns by itself.
