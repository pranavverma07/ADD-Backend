# ADD-Backend

The server for [ADD](https://github.com/pranavverma07/ADD): visits, prescriptions, orders and the medicine
kiosk. Node.js 20.19 or newer, Express and MongoDB.

## Try it

```bash
npm install
```

```bash
npm run demo
```

The demo needs no MongoDB account: it uses a temporary database with sample accounts, and forgets everything
when it stops. The first start downloads MongoDB, which takes a few minutes. Do this before a presentation.

It prints the address to enter in the app, the kiosk key, and the clinic code that doctors need to sign up.

## Run it with MongoDB Atlas

1. Copy `.env.example` to `.env` and fill in `MONGODB_URI`. Never commit `.env`.
2. In Atlas, allow your computer's address under **Network Access**.
3. Start the server:

```bash
npm start
```

Use a new database name, such as `add`. Data from version 1 of this server has a different layout.
A MongoDB on your own computer works only as a replica set, because the server uses transactions.

## Where things are

| Folder | What it is |
| --- | --- |
| `Models` | The MongoDB collections, and the unique indexes that prevent double bookings |
| `Services` | The rules: who may do what, and when |
| `Routing` | The web address of every action |
| `Middleware` | Sign-in checks and error messages |
| `Public/kiosk` | The kiosk screen for a browser, at `/kiosk` |

## API

Everything is JSON under `/api`. After signing in, send `Authorization: Bearer <token>`.
Errors look like `{"error": "A sentence the app can show."}`.

| Who | Call | What it does |
| --- | --- | --- |
| Anyone | `POST /patient/signup`, `/patient/login`, `/doctor/signup`, `/doctor/login` | Returns `token` and `profile` |
| Both | `GET /me`, `POST /logout` | |
| Both | `GET /medicines`, `/doctors`, `/doctors/:id/slots` | |
| Both | `GET /appointments`, `/prescriptions`, `/notifications` | Only their own |
| Both | `POST /appointments/:id/cancel`, `/notifications/read` | |
| Patient | `POST /appointments` | Books a visit |
| Patient | `GET /orders`, `POST /orders`, `POST /orders/:id/cancel` | Buys from the cart or a prescription |
| Doctor | `GET /patients/:code` | Name, and history if they have treated or are booked with this patient |
| Doctor | `POST /prescriptions`, `POST /appointments/:id/complete` | |
| Kiosk | `POST /kiosk/lookup`, `/kiosk/dispense` with `{"code": "ABCD2345"}` | Shows an order, then hands it out once |
| Kiosk | `GET /kiosk/stock`, `POST /kiosk/restock` with `{"medicineId": 9, "packs": 20}` | For refilling |

The kiosk sends the header `X-Kiosk-Key` instead of a token. Hand out medicines only after `dispense` answers 200.

## Rules the server enforces

- Prescription-only medicines can only be ordered with a valid prescription. It works once and lasts 30 days.
- Everyday medicines have a limit per order.
- A visit time, a prescription, a pickup code and the last pack on the shelf can each be used by one person only,
  even when two requests arrive at the same moment.
- Passwords and sign-in tokens are only stored as hashes. Five wrong passwords block a login for a minute.

## Tests

```bash
npm test
```

They send real requests to the server with a temporary MongoDB.

## Before real patients use it

- **Payment** is simulated. A payment gateway belongs in `Services/orders.js`.
- **Medicine data** in `Services/catalogue.js` is sample data. A pharmacist must check it.
- **Doctors** are only checked with the clinic code. Check their registration with the medical council.
- **https** is needed as soon as the server is reachable from the internet.
