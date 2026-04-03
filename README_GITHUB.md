# CashPro Deployment Guide

Your CashPro application is ready to be hosted on GitHub Pages! This will allow you to access your recording system from any computer using a simple website link.

## ⚠️ CRITICAL: Security Warning
Your daily transactions are stored in your `cash_data_db.json` file. 
- **NEVER upload `cash_data_db.json` to GitHub.** 
- GitHub is public. If you upload the data file, your financial records will be visible to everyone on the internet.
- Only upload the code files (`index.html`, `js/`, `css/`) to GitHub.

## How to Deploy to GitHub Pages

1. **Move your Database:** Move `cash_data_db.json` into this folder (`d:\cash report\`) for organization, but remember **not** to select it when uploading to GitHub.
2. **Create a Repository:** Create a new **Public** repository on [GitHub](https://github.com/new).
3. **Upload Files:** In the repository, click "uploading an existing file" and drag-and-drop these files/folders:
   - `index.html`
   - `js/` (folder)
   - `css/` (folder)
4. **Commit:** Scroll down, write a message like "Initial upload", and click "Commit changes".
5. **Enable Pages:** 
   - Go to **Settings** -> **Pages**.
   - Under "Branch", select `main` (or `master`) and click **Save**.
6. **Access:** Wait 2 minutes, and your link will appear at the top: `https://[username].github.io/[repo-name]/`.

## How to use on a new PC
1. Put this `cash report` folder (including your `.json` file) on a USB drive.
2. On any PC, open your new GitHub link in the browser.
3. Go to **Settings** -> **Connect Existing Database**.
4. Select the `cash_data_db.json` file from your USB drive.

Your data is totally private because it never leaves your computer or USB drive, but the app code is now accessible from anywhere!
