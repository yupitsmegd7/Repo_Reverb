# RosterTrim

RosterTrim helps workshop organizers remove duplicate email addresses from a registration CSV. It keeps the first row for each address.

## Install and run

Use Node.js 20 and npm. Run these commands in the project root.

```sh
npm ci
npm run demo
```

## Example

The demo reads examples/guests.csv. It trims spaces and lowercases each address before checking whether that address has already appeared. The original rows remain unchanged.

Expected output: 3 rows, 2 unique emails, 1 duplicate

Run `npm test` to check the duplicate and all-distinct examples.

## Limits

This teaching fixture reads a simple name,email file without quoted commas. It counts distinct addresses and cannot verify individual attendance.
