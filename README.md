# Auto-Email Sender

A complete desktop application built using Electron, React, and Tailwind CSS for bulk email automation. This tool allows you to manage multiple SMTP accounts, create HTML email templates, manage recipient lists, and run multiple automated email campaigns simultaneously.

## Features

- **Multi-Account Management**: Add and manage multiple SMTP accounts with connection testing.
- **Template Management**: Create and preview rich HTML email templates.
- **Recipient Management**: Upload recipients via CSV or manual entry.
- **Campaign Manager**: Run multiple independent campaigns in the background with real-time progress tracking.
- **Rate Limiting**: Built-in delay mechanism (sends one email every 3 seconds per campaign) to avoid rate limits.
- **Local Data Storage**: All data is securely stored locally in JSON format (accounts, templates, recipients).

## Tech Stack

- **Frontend**: React, Tailwind CSS
- **Backend/Desktop**: Electron, Node.js
- **Tooling**: electron-vite
- **Email**: Nodemailer for SMTP delivery
- **Data Parsing**: PapaParse for CSV handling

## Installation

1. Clone the repository
2. Install dependencies:
   ```bash
   npm install
   ```
3. Run the development server:
   ```bash
   npm run dev
   ```
4. Build for production:
   ```bash
   npm run build
   ```

## Usage

1. Go to the **Accounts** tab to add your SMTP details (e.g., Gmail with App Passwords).
2. Create an email template in the **Templates** tab.
3. Add your target audience in the **Recipients** tab (supports CSV upload).
4. Navigate to the **Campaigns** tab, select your account, template, and recipient list, and click **Start Campaign**.

## Project Structure

- `src/main/` - Electron main process (Campaign Manager, IPC handlers, File storage)
- `src/preload/` - Context bridge for secure IPC communication
- `src/renderer/` - React UI, Tailwind styles, and frontend components
