SPORHAKKIN

Connecting Sports Clubs with People Who Want to Support Sports

SPORHAKKIN is a pilot platform designed to connect sports clubs and organizations with individuals and institutions interested in supporting sports development.

The platform provides a structured application and review process to help sports organizations communicate their needs and submit supporting documents.

Current Pilot Features

* Main website and institutional application form.
* Administrative dashboard.
* Node.js backend server.
* SQLite database for local application storage.
* PDF, PNG and JPG document uploads (maximum 2 MB per file).
* Administrative review of club registration, authorization, needs evidence and donation/payment eligibility.
* Automatic application checks every 12 seconds while the dashboard is open.
* Optional browser desktop notifications.
* Protected document downloads requiring administrator authentication.

Technology

* Node.js
* SQLite
* HTML, CSS and JavaScript
* Local server architecture

Getting Started

1. Run start.bat from the project folder.
2. Set an administrator email address and a password of at least 12 characters on first launch.
3. Keep the terminal window open.
4. Open http://localhost:3000 in your browser.
5. Access the administration panel at http://localhost:3000/admin.html.

The launcher checks for a local Node.js installation and then looks for a Node.js installation inside Codex.

Application Review Process

Sports clubs submit their applications through the institutional application form.

The administrator manually reviews:

* Club registration.
* Application authorization.
* Evidence of organizational needs.
* Donation or payment pathway eligibility.

Clubs do not currently have individual login accounts.

Privacy and Legal Considerations

Before accepting real institutional applications:

* The actual data controller and contact email must be configured.
* The privacy notice in public/kvkk-aydinlatma.html must be completed and legally reviewed.
* The KVKK review checkbox must be approved in the administration panel.

The application form remains closed until these requirements are completed.

Current Limitations

* Donation and payment collection are disabled.
* No payment provider is connected.
* Donation campaigns require the relevant legal authorization or exemption.
* Email notifications require an external email provider.
* The database is stored locally at data/sporhakki.sqlite.
* The default server is accessible only from the local computer (127.0.0.1).
* The application is not yet deployed to a public hosting environment.

For public deployment, a Node.js-compatible hosting environment, appropriate network configuration and persistent storage are required.

Data Protection

Applications should only contain information necessary for the review process.

Names, identity details, health information or participant lists of child athletes must not be uploaded.

Deleting the data folder will permanently remove locally stored application records and documents.

Project Status

Working Pilot System — Local Environment

SPORHAKKIN is currently in its pilot stage. Its purpose is to establish a transparent and structured process for sports organizations to communicate their needs and connect with potential supporters.

⸻

Developed as an independent sports technology initiative.
