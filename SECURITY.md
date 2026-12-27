# Reporting a security or privacy problem

If a problem could expose people, private data or credentials, do not post the details in a public issue or pull request.

Open this repository's **Security** tab on GitHub and choose **Report a vulnerability**. If that is not available, open an issue that only asks for a private contact.

Describe the version, what happens and the smallest example that shows it. Use made-up data. Leave out passwords, exact personal locations, tickets and phone numbers. Test only on your own copy.

The app runs in the browser. Visitors can read everything in `public/`, the built site and any variable that starts with `VITE_`. Never put a secret in those places. If one was exposed, cancel it with its provider first.

For a wrong time or station, see [contributing](CONTRIBUTING.md).
