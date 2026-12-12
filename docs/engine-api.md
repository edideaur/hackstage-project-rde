# Tracking engine → members' app API

The members' app never copies earnings into its database. It calls the engine per request.

## Endpoint

`GET {ENGINE_API_URL}/api/member-earnings?memberId={memberId}`

Headers:

```
Accept: application/json
Authorization: Bearer {ENGINE_API_TOKEN}
```

Response:

```json
{
  "asOf": "2026-12-12",
  "currency": "RON",
  "total": 2510,
  "rows": [
    {"society": "UPFR", "song": "Song title", "amount": 1240, "status": "estimate"}
  ]
}
```

- `rows[].amount` is an estimate, not a confirmed payment.
- The app displays the `asOf` date and a visible estimate disclaimer.
- On error the app shows a retry message; it does not persist the response.
- Without `ENGINE_API_URL`, the app serves a clearly labelled mock so the hackathon demo works.

## Privacy

- Send only the member identifier needed to scope the catalogue.
- Never return label-level data, member vote intentions or contact data.
- The app does not write the response anywhere.
