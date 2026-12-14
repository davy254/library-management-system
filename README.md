# Library Management System

# Library Management System

![CI](https://github.com/davy254/library-management-system/actions/workflows/ci.yml/badge.svg)

A full-stack library system: patrons browse the catalog, keep a reading list, request books, book study spaces and pay late fines with M-Pesa; librarians approve requests, record returns and manage bookings.

**Stack:** NestJS and Prisma (PostgreSQL on Supabase) for the API, React, Vite and Tailwind CSS for the client, JWT authentication, and M-Pesa (Daraja sandbox) for fine payments.

**Advanced feature: book reviews and star ratings.** Patrons who have borrowed and returned a book can rate it from 1 to 5 stars and leave a comment. Averages and a 1-to-5 breakdown appear on the book page, ratings show on catalog cards, and the catalog can be sorted by top rated. Librarians can moderate reviews.


## Features

**Patrons**
- Browse the catalog with debounced search, genre filter and sorting (including top rated)
- Keep a reading list that survives page reloads and merges into the account at login
- Request books, track request status, due dates and fines
- Book study spaces, with clash detection, and cancel bookings
- Pay late fines with M-Pesa
- Rate and review books they have returned (the advanced feature)

**Librarians**
- Approve, reject and mark requests as returned, with automatic fines for late returns
- View and cancel bookings, and see M-Pesa payments with masked phone numbers
- Moderate reviews

**Engineering**
- JWT authentication with role-based access, validation on every input, and rate-limited login
- Row locking to prevent double-booking and over-lending
- Automated unit and end-to-end tests, run by GitHub Actions on every push
- Deployed on Render with a Supabase PostgreSQL database

**Live app:** <https://library-management-system-frontend-l5xa.onrender.com>

## Screenshots

| Catalog | Book page with reviews |
|---|---|
| ![Catalog](docs/screenshots/catalog.png) | ![Book detail](docs/screenshots/book-detail.png) |

| My requests and fines | Librarian requests |
|---|---|
| ![My requests](docs/screenshots/my-requests.png) | ![Admin requests](docs/screenshots/admin-requests.png) |

| Booking a space | Passing CI |
|---|---|
| ![Booking](docs/screenshots/booking.png) | ![CI run](docs/screenshots/ci.png) |

## Contents

- [Project structure](#project-structure)
- [Getting started](#getting-started)
- [Schema Decisions](#schema-decisions)
- [Prisma vs. a Document Database](#prisma-vs-a-document-database)
- [API](#api)
  - [Overview](#overview) · [Auth decisions](#auth-decisions) · [Borrow requests](#borrow-requests-patron) · [Admin borrow routes](#admin-borrow-routes-librarian-only) · [Fine calculation](#fine-calculation) · [Spaces and bookings](#spaces-and-bookings) · [Admin bookings](#admin-bookings-librarian-only) · [Reviews and ratings](#reviews-and-ratings) · [Postman collection](#postman-collection)
- [Fine payments with M-Pesa](#fine-payments-with-m-pesa)
- [Frontend (client)](#frontend-client)
  - [Routes](#routes) · [Folder structure](#folder-structure) · [Components](#components) · [Catalog](#catalog) · [Reading list, authentication and booking](#reading-list-authentication-and-booking) · [Admin pages](#admin-pages-stretch) · [Paying fines in the UI](#paying-fines-in-the-ui-stretch) · [Reviews and ratings](#reviews-and-ratings-advanced-feature)
- [Testing](#testing)
- [Deployment](#deployment)
- [Known limitations](#known-limitations)

## Project structure

```
library-management-system/
├── README.md
├── DEPLOYMENT.md                   hosting setup and issues resolved
├── .github/
│   ├── workflows/ci.yml            tests and builds on every push
│   └── pull_request_template.md
├── docs/
│   └── postman_collection.json     requests for every endpoint
├── api/                            NestJS API
│   ├── .env.example                variable names with placeholders (copy to .env)
│   ├── prisma/
│   │   ├── schema.prisma           models, enums and relations
│   │   ├── migrations/             recorded database changes
│   │   └── seed.ts                 genres, books and spaces
│   ├── prisma7.config.ts           Prisma CLI configuration (reads DATABASE_URL)
│   ├── test/                       end-to-end tests and shared test helpers
│   │   ├── helpers/                Prisma mock, frozen clock, e2e app builder
│   │   └── *.e2e-spec.ts           auth, roles, bookings, borrow and review flow, health
│   └── src/
│       ├── main.ts                 starts the server
│       ├── app.setup.ts            validation pipe and CORS, shared with the tests
│       ├── auth/                   register, login, JWT strategy, guards, roles
│       ├── users/                  profile
│       ├── genres/                 genre CRUD
│       ├── books/                  book CRUD, search, filtering, pagination
│       ├── borrow-requests/        requests, admin routes, fine calculator
│       ├── bookings/               spaces, bookings, booking rules
│       ├── reviews/                reviews and ratings
│       ├── fine-payments/          M-Pesa payments and admin list
│       ├── prisma/                 PrismaService and PrismaModule
│       └── generated/prisma/       generated Prisma client (not committed)
│   (unit tests, `*.spec.ts`, sit next to the code they test)
└── client/                         React + Vite app
    ├── .env                        VITE_API_URL
    └── src/                        see "Folder structure" under Frontend
```

## Getting started

**Prerequisites:** Node.js 24.9 or newer (the API is built on Nest 12, which ships as ES modules and needs it, and the tests need it too), npm, a PostgreSQL database (this project uses Supabase), and optionally Postman for the API and a tunnel such as ngrok for testing payments.


### Run the API

1. Install dependencies:
   ```bash
   cd api
   npm install
   ```
2. Copy `api/.env.example` to `api/.env` and fill in the values from the [environment variables](#environment-variables) table below. Never commit `.env`.
3. Generate the Prisma client and apply the migrations. The generated client is not committed, so this step is required before the API can build or start:
   ```bash
   npx prisma generate
   npx prisma migrate dev
   ```
4. Seed the database with 4 genres, 16 books and 5 spaces (safe to run more than once):
   ```bash
   npx tsx prisma/seed.ts
   ```
5. Start the API:
   ```bash
   npm run start:dev
   ```

**Creating a librarian account.** Registration always creates a `PATRON`. Register normally, then change that user's `role` to `LIBRARIAN` in the `User` table (for example in the Supabase table editor) and log in again, because the role is stored in the token.

### Run the client

1. Make sure the API is running.
2. Install and start the client:
   ```bash
   cd client
   npm install
   npm run dev
   ```
3. The API address is set in `client/.env`:
   ```env
   VITE_API_URL=http://localhost:3000
   ```
   Variables prefixed with `VITE_` are bundled into the browser code, so never put secrets in this file. Restart the dev server after editing `.env`.

### Environment variables

| Variable | Where | Required | Purpose |
|---|---|---|---|
| `DATABASE_URL` | `api/.env` | Yes | PostgreSQL connection string (Supabase session pooler) |
| `JWT_SECRET` | `api/.env` | Yes | Signs login tokens. The API refuses to start without it. Generate one with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"` |
| `PORT` | `api/.env` | No | API port (default `3000`) |
| `MPESA_ENV`, `MPESA_CONSUMER_KEY`, `MPESA_CONSUMER_SECRET`, `MPESA_SHORTCODE`, `MPESA_PASSKEY`, `MPESA_CALLBACK_BASE_URL`, `MPESA_CALLBACK_SECRET` | `api/.env` | Only for fine payments | See [Fine payments with M-Pesa](#fine-payments-with-m-pesa) |
| `VITE_API_URL` | `client/.env` | Yes | API address. Public values only, because it is bundled into the browser code |

## Schema Decisions

### Book references Genre instead of embedding it

Each `Book` stores a `genreId` foreign key that points to a row in the `Genre` table, rather than carrying its own copy of the genre details. A genre is shared by many books, so it makes sense to store it once.

- **One source of truth.** Renaming a genre means updating a single row, not every book in that genre.
- **No inconsistent copies.** If genre names were typed into each book, the same genre could end up spelled several ways ("Sci-Fi", "Science Fiction", "scifi"). With a reference, every book points to the same row.
- **The database enforces valid data.** The foreign key stops a book from pointing to a genre that doesn't exist.
- **Genres are useful on their own.** Listing all genres or counting the books in each one is simple, without scanning every book.
- **The relationship fits the data.** One genre has many books and each book has one genre, which is a natural one-to-many relation.

The trade-off is that reading a book's genre needs a join. Prisma handles this with `include: { genre: true }`. Embedding would only be simpler if genre data were always read together with the book, never shared and rarely changed, and that isn't true here.

### Role is an enum

`User.role` uses a `Role` enum with two values, `PATRON` and `LIBRARIAN`. An enum limits the field to a fixed set of valid values, so typos like `"libarian"` can't be saved. New users default to `PATRON`, the lower-privilege role.

### Unique fields

- `User.email` is unique so two accounts can't share an email address.
- `Genre.name` is unique so the same genre can't be created twice.
- `Book.isbn` is unique so the same book can't be added twice.

### Optional fields

`Book.isbn` and `Book.publishedYear` are optional, because older or informal titles may not have an ISBN or a known publication year. Fields every book needs (`title`, `author`, `genreId`) are required.

### Seed data

`api/prisma/seed.ts` is safe to run repeatedly. It creates 4 genres (Science Fiction, Fantasy, Mystery, African Literature) with 4 books each (16 in total), but only when the catalog is empty, and it upserts 5 library spaces by name. It never deletes books, so loan history is preserved. Each genre is created first so that its books can use the genre's `id`.

### Borrowing and booking models

| Model | Purpose |
|---|---|
| `BorrowRequest` | One request per book per patron. Tracks status, due date, return date, fine and fine payment. `note` is the patron's message and `decisionNote` is the librarian's reason |
| `Space` | A bookable room (name, capacity, active flag) |
| `Booking` | A reservation of one space for a time range by one user |
| `FinePayment` | One row per M-Pesa payment attempt for a fine (status, amount, phone, Safaricom IDs, receipt code). `BorrowRequest.finePaidAt` is set only after a successful payment, so cancelled or failed attempts never mark a fine as paid |

**Status enums.** `BorrowStatus` (`PENDING`, `APPROVED`, `REJECTED`, `RETURNED`), `BookingStatus` (`CONFIRMED`, `CANCELLED`) and `FinePaymentStatus` (`PENDING`, `SUCCESS`, `FAILED`) restrict each record to valid states.

**Overdue is derived, not stored.** A request is overdue when it is `APPROVED` and its `dueDate` has passed. Storing that as a status would be wrong as soon as time passed unless a background job kept it updated, so it is computed when needed.

**Stock is computed from loans.** Availability of a book is `totalCopies` minus its `APPROVED` requests. There is no separate "available copies" counter that could drift out of sync with the real loan records.

**Fines are whole shillings (`Int`).** Floating-point numbers cannot represent decimals exactly, which is risky for money.

**Loan and booking history is protected.** Relations use `onDelete: Restrict`, so a user, book or space that has history cannot be deleted by accident. (Reviews, by contrast, cascade.)

**Indexes** on `(bookId, status)` and `(spaceId, startsAt, endsAt)` support the stock check and the booking overlap check.

### Reviews

`Review` links a user to a book through two foreign keys (`bookId` and `userId`), with a 1 to 5 `rating`, an optional `comment`, and `createdAt` / `updatedAt` timestamps.

- `@@unique([bookId, userId])` limits each user to one review per book. The API checks first for a friendly message, and the constraint settles any race between two simultaneous requests.
- Deleting a book or user also deletes their reviews (`onDelete: Cascade`), unlike loans and bookings, which are protected history.
- The 1 to 5 range is enforced by the API (the schema cannot express it).
- An index on `(bookId, createdAt)` supports listing a book's newest reviews.

## Prisma vs. a Document Database

I haven't used a document database like MongoDB, but I have worked with JSON, which is
the format those databases store. With JSON, I would naturally write a book as one
object with the genre nested inside it, like `{ "title": "Dune", "genre": "Science
Fiction" }`. In Prisma that felt different: I had to define a separate `Genre` table
first, link each book to it with a `genreId`, and create genres before books in the
seed script. It was more work up front than nesting, but the database now rejects
a book whose `genreId` doesn't match a real genre, and a genre can be renamed in one
place instead of in every book.

## API

### Overview

Public routes need no token. Routes marked **Librarian** need an `Authorization: Bearer <token>` header from a LIBRARIAN account, and **Logged in** means any valid token. Request bodies are validated with class-validator DTOs, and unknown fields are stripped (`ValidationPipe({ whitelist: true })`), so clients cannot set server-controlled fields.

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/auth/register` | Public | Create a `PATRON` account |
| POST | `/auth/login` | Public (5 per minute) | Log in, receive a JWT |
| GET | `/users/profile` | Logged in | The caller's profile |
| GET | `/genres`, `/genres/:id` | Public | Browse genres |
| POST, PATCH, DELETE | `/genres`, `/genres/:id` | Librarian | Manage genres |
| GET | `/books` (`genreId`, `search`, `page`, `limit`) | Public | Browse and search books |
| GET | `/books/:id` | Public | One book |
| POST, PATCH, DELETE | `/books`, `/books/:id` | Librarian | Manage books |
| POST | `/borrow-requests` | Logged in | Request to borrow a book |
| GET | `/borrow-requests/mine` | Logged in | The caller's requests |
| GET | `/admin/borrow-requests` | Librarian | List requests (`status`, `overdue`, `page`, `limit`) |
| PATCH | `/admin/borrow-requests/:id` | Librarian | Approve, reject or mark returned |
| GET | `/spaces` | Public | List bookable spaces |
| POST | `/bookings` | Logged in | Book a space |
| GET | `/bookings/mine` | Logged in | The caller's bookings |
| PATCH | `/bookings/:id/cancel` | Owner or librarian | Cancel a booking |
| GET | `/admin/bookings` | Librarian | List bookings (`spaceId`, `status`, `date`, `upcoming`) |
| POST | `/fine-payments` | Logged in | Start an M-Pesa payment for a fine |
| GET | `/fine-payments/:id` | Payment owner | Payment status |
| POST | `/fine-payments/callback/:secret` | Safaricom | Payment result (secret in the URL) |
| GET | `/admin/fine-payments` | Librarian | List payments; `meta.collected` is the total of successful ones |
| GET | `/books/:bookId/reviews` | Public | Reviews for a book, with `summary` (average, count, 1 to 5 breakdown) |
| GET | `/books/:bookId/reviews/mine` | Logged in | Whether the caller may review this book, and their review |
| POST | `/books/:bookId/reviews` | Logged in | Review a book you have returned (one per book) |
| PATCH | `/reviews/:id` | Author | Edit your review |
| DELETE | `/reviews/:id` | Author or librarian | Delete a review |
| GET | `/health` | Public | Liveness check for the hosting platform. Answers `{"status":"ok"}` and never queries the database |

`GET /books` and `GET /books/:id` also return `ratingAverage` and `ratingCount` for each book.

### Auth decisions

- Passwords are hashed with bcrypt before saving, and the hash is never returned in a response.
- Login returns a JWT that expires after one hour. The token carries the user's role.
- Registration always creates a `PATRON`. A librarian account is created by changing the `role` value in the database, so nobody can promote themselves through the public API.
- Role changes only apply after the user logs in again, because the role is stored in the token.

### Borrow requests (patron)

| Method | Route | Access | Purpose |
|---|---|---|---|
| POST | `/borrow-requests` | Logged in | Request to borrow one book (`bookId`, optional `note`) |
| GET | `/borrow-requests/mine` | Logged in | List the caller's own requests, newest first |

**Rules:**
- The requesting user always comes from the JWT, never from the request body, so a patron cannot file requests on someone else's behalf. Server-controlled fields (`status`, `dueDate`, `fineAmount`) cannot be set by clients.
- The book must exist (`404`).
- A user cannot have two **active** (`PENDING` or `APPROVED`) requests for the same book (`409`). A new request is allowed after a rejection or a return.
- Stock is not checked when a request is created, only when a librarian approves it, so patrons can request books that are currently all out.
- Responses include `isOverdue`, calculated at read time (approved and past the due date) rather than stored.

The frontend sends one request per book in the reading list.

### Admin borrow routes (librarian only)

| Method | Route | Purpose |
|---|---|---|
| GET | `/admin/borrow-requests` | List requests with the requester and book. Filters: `status`, `overdue=true`, `page`, `limit` |
| PATCH | `/admin/borrow-requests/:id` | Approve, reject or mark returned (`status`, optional `decisionNote`) |

Both require a valid JWT and the `LIBRARIAN` role (`401` without a token, `403` for patrons).

**Status rules.** A request can only move along these paths; anything else returns `409`:

| From | To |
|---|---|
| `PENDING` | `APPROVED` or `REJECTED` |
| `APPROVED` | `RETURNED` |
| `REJECTED`, `RETURNED` | (final) |

**What the server sets.** The librarian only chooses the outcome. On approval the server sets `decidedAt` and a due date 14 days ahead; on rejection `decidedAt`; on return `returnedAt` and the fine. Values live in `borrow-policy.ts` (`LOAN_PERIOD_DAYS = 14`, `FINE_RATE_PER_DAY = 20` KES).

**Fines.** On return, `fineAmount = calculateFine(dueDate, returnedAt, FINE_RATE_PER_DAY)`: zero if on time, otherwise every started day late is charged.

**Stock and concurrency.** Approving checks that approved loans are below the book's `totalCopies`. The check and the update run in one database transaction that locks the book's row (`SELECT ... FOR UPDATE`), so two simultaneous approvals cannot both take the last copy. Updates also include the expected current status, so two librarians acting on the same request cannot overwrite each other (the second gets `409`).

**Notes.** `note` is the patron's message; `decisionNote` is the librarian's reason (for example why a request was rejected).

**Books with history.** A book that has borrow requests cannot be deleted (`409`), because loan history is protected.

### Reviews and ratings

| Rule | Behaviour |
|---|---|
| Who can review | Only a patron with a `RETURNED` borrow request for that book (`403` otherwise). The rule lives in one method, `hasReturnedBook` |
| One review per book | A second attempt returns `409`; editing is done with `PATCH` |
| Rating and comment | Whole number 1 to 5 (`400` otherwise); optional comment of up to 1000 characters, trimmed, with an empty comment stored as `null` |
| Edit | Authors only. Someone else's review id returns `404`, so ids are not revealed |
| Delete | Authors, or any librarian (moderation). Librarians can remove reviews but not rewrite them |
| Privacy | Reviews show the reviewer's **name** only, never their email |

`GET /books/:bookId/reviews` returns `{ data, meta, summary }`, where `summary` has the average (one decimal, or `null` with no reviews), the review count and a `distribution` of counts for 1 to 5 stars. One grouped query computes all three. The catalog list uses a second grouped query for the whole page of books, so ratings cost one extra query rather than one per book.

### Fine calculation

`api/src/borrow-requests/fine-calculator.ts` exports a pure, typed function:

```ts
calculateFine(dueDate: Date, returnDate: Date, ratePerDay: number): number
```

| Rule | Behaviour |
|---|---|
| On time (returned at or before the due time) | `0` |
| Late | Every started day counts: `ceil(time late / 24 hours) × ratePerDay` |
| Units | Whole shillings (KES), matching the integer `fineAmount` column |
| Invalid input (invalid date, negative or fractional rate) | Throws `RangeError` instead of returning a wrong amount |

The function has no database access and no dependency on the current time, so it behaves identically everywhere and is easy to test. Calculations use millisecond timestamps, so server time zones do not affect the result. The tests are described in [Testing](#testing).

### Spaces and bookings

| Method | Route | Access | Purpose |
|---|---|---|---|
| GET | `/spaces` | Public | List bookable spaces |
| POST | `/bookings` | Logged in | Book a space (`spaceId`, `startsAt`, `endsAt`) |
| GET | `/bookings/mine` | Logged in | List the caller's bookings |
| PATCH | `/bookings/:id/cancel` | Owner or librarian | Cancel a booking |

**Times.** `startsAt` and `endsAt` are ISO 8601 timestamps that must include a time zone (for example `2026-12-05T10:00:00+03:00`); values without one are rejected, so the server never guesses.

**Rules** (`api/src/bookings/booking-rules.ts`, pure functions covered by unit tests):

| Rule | Value |
|---|---|
| Start Time | Must start in the future |
| Opening hours | 08:00 to 20:00, judged in the library's time zone (`Africa/Nairobi`) rather than the server's |
| Duration | 30 minutes to 4 hours, within a single day |
| Advance booking | Up to 30 days ahead |

**Double-booking prevention.** Two bookings overlap when each starts before the other ends (`existing.startsAt < new.endsAt` and `existing.endsAt > new.startsAt`); back-to-back bookings are allowed. `POST /bookings` runs this check with Prisma `findFirst` against `CONFIRMED` bookings and throws `409 Conflict` on overlap. The check and the insert run in one transaction that locks the space's row (`SELECT ... FOR UPDATE`), so two simultaneous requests for the same slot cannot both succeed. The conflict message does not reveal who holds the space.

**Cancelling** sets the status to `CANCELLED` and keeps the record, which frees the slot again. Patrons can cancel their own bookings (someone else's returns `404`); librarians can cancel any booking. Past bookings cannot be cancelled.

As with borrow requests, the user always comes from the JWT, never from the request body.

### Admin bookings (librarian only)

| Method | Route | Purpose |
|---|---|---|
| GET | `/admin/bookings` | List all bookings with the space and the person who booked |

Requires a valid JWT and the `LIBRARIAN` role (`401` without a token, `403` for patrons).

| Query parameter | Meaning |
|---|---|
| `spaceId` | Only bookings for one space |
| `status` | `CONFIRMED` or `CANCELLED` (anything else returns `400`) |
| `date` | `YYYY-MM-DD`: bookings that fall on that day **at the library** (`Africa/Nairobi`) |
| `upcoming=true` | Confirmed bookings that have not finished yet, soonest first |
| `page`, `limit` | Pagination (default 20 per page, maximum 100) |

All filters can be combined; each one narrows the result. The response is `{ data, meta }` with `meta.total`, `page`, `limit` and `totalPages`. Each booking includes `space` (id, name, capacity) and `user` (id, name, email); password hashes are never selected.

A "day" is calculated in the library's time zone, not UTC: `2026-12-05` runs from `2026-12-04T21:00:00Z` to `2026-12-05T21:00:00Z`. The helper uses a fixed `+03:00` offset, which is correct because Kenya does not observe daylight saving; a zone with daylight saving would need a different implementation.

Librarians manage bookings by finding them here and cancelling with `PATCH /bookings/:id/cancel`, which allows a librarian to cancel any booking.

### Postman collection

`docs/postman_collection.json` contains a request for every endpoint, including the expected-failure cases (`401`, `403`, `404`, `409`, `400`).

| Folder | Contents |
|---|---|
| Auth | Register, login, and logins for a patron and a librarian account |
| Genres, Books, Users | Catalog and profile endpoints |
| Borrow Requests | Create (plus duplicate, unknown-book and no-token cases), list my requests |
| Admin - Borrow Requests | List with filters, approve, reject, mark returned, and a patron-forbidden case |
| Spaces & Bookings | List spaces, create bookings (plus conflict, missing time zone, no-token cases), my bookings, cancel |
| Admin - Bookings | List with filters (`spaceId`, `status`, `date`, `upcoming`), cancel any booking |
| Fine Payments | Start a payment (plus invalid phone, not-your-request and no-token cases), check status, and a wrong-secret callback case |
| Admin - Fine Payments | List payments (all, paid, failed) and a patron-forbidden case |
| Reviews | List, my status, create (plus duplicate, not-returned, invalid rating, unknown book and no-token cases), edit, delete, and librarian moderation |

**Using it:**
1. Import the collection into Postman.
2. In the collection's **Variables** tab, set the *current values* of `patronEmail`, `patronPassword`, `librarianEmail` and `librarianPassword` to real accounts (a librarian is a normal account promoted in the database).
3. Run **Login as Patron** and **Login as Librarian**. Their test scripts store the tokens in `patronToken` and `librarianToken`.
4. To try the payment requests, set the current values of `mpesaPhone` (a Safaricom number) and `borrowRequestId` (a returned request with an unpaid fine).
5. To try the review requests, set the current value of `notReturnedBookId` to a book the patron has not returned, and make sure the patron has a returned loan for `bookId` (create, approve and return a request first).

Create requests save the new record's id (`borrowRequestId`, `bookingId`) so approving, returning and cancelling work without copying ids. A collection-level pre-request script generates a booking slot one week ahead (10:00 to 11:30, UTC+3), so booking requests keep working as time passes. Optional query filters are included as unticked parameters.

## Fine payments with M-Pesa

Patrons can pay overdue-book fines from their phone. The API starts an M-Pesa Express (STK Push) request through Safaricom's Daraja API. The patron approves it with their M-Pesa PIN. The fine is marked as paid only after Safaricom confirms the payment.

> Status: tested against the Daraja **sandbox** only. See [Going live](#going-live) before using real money.

### Payment provider

The stretch task names Stripe or Paystack; this project uses **M-Pesa (Safaricom Daraja STK Push, sandbox)** instead, because it is the dominant payment method in Kenya. The requirement that payments are verified server-side before a fine is marked paid is met in the same way: `finePaidAt` is only set after Safaricom confirms the payment (through the callback, or by the server asking Safaricom directly with an STK Query), never from anything the browser claims.

Safeguards: the amount is read from the database; the callback URL contains a secret and must match a known `CheckoutRequestID` and the expected amount; repeated callbacks are ignored; and each payment attempt is stored in its own `FinePayment` table with the M-Pesa receipt code.

### How it works

```
Patron                API                         Safaricom (Daraja)
  |  POST /fine-payments  |                              |
  |---------------------->|  create FinePayment (PENDING)|
  |                       |  STK Push request ---------->|
  |                       |<-------- CheckoutRequestID --|
  |<-- { id, status } ----|                              |
  |        PIN prompt on the patron's phone <------------|
  |                       |<---- callback (result) ------|
  |                       |  SUCCESS: set finePaidAt     |
  |  GET /fine-payments/:id (polling)                    |
  |---------------------->|                              |
  |<-- { status } --------|                              |
```

1. The patron asks to pay the fine on one returned borrow request, with their phone number.
2. The API checks the request, copies the **amount from the database**, and saves a `FinePayment` row with status `PENDING`.
3. The API sends the STK Push. Safaricom shows a PIN prompt on the phone.
4. Safaricom calls the API callback with the result. The API sets the payment to `SUCCESS` or `FAILED`.
5. On `SUCCESS`, the API sets `BorrowRequest.finePaidAt` in the same database transaction.
6. The client polls `GET /fine-payments/:id` until the status is no longer `PENDING`.

If the callback is late or lost, the status route asks Safaricom directly once the payment is more than 20 seconds old. If the status check confirms a payment first, a callback that arrives afterwards can still add the M-Pesa receipt code to it.

### Data model

`FinePayment` has one row per payment attempt. A fine can have many attempts, for example after a cancelled prompt.

| Field | Purpose |
| --- | --- |
| `status` | `PENDING`, `SUCCESS` or `FAILED` |
| `amount` | Fine in KES, copied from `BorrowRequest.fineAmount` on the server |
| `phone` | Phone number in `2547XXXXXXXX` format |
| `checkoutRequestId` | Safaricom's ID for the request; the callback uses it to find the row. Unique |
| `merchantRequestId` | Second ID returned by Safaricom |
| `mpesaReceipt` | M-Pesa receipt code on success. Unique |
| `resultCode`, `resultDesc` | Result text from Safaricom, useful for debugging |
| `createdAt`, `completedAt` | Start and end time of the attempt |
| `borrowRequestId`, `userId` | The fine being paid and the patron paying it |

`BorrowRequest.finePaidAt` is the single source of truth for "is this fine paid".

### Setup

**1. Create a Daraja sandbox app**

1. Sign up or log in at <https://developer.safaricom.co.ke>.
2. Under **My Apps**, create a sandbox app and enable the M-Pesa Express (Lipa na M-Pesa Online) product.
3. Copy the **Consumer Key** and **Consumer Secret** from the app's Keys tab.
4. On the M-Pesa Express API page, copy the sandbox **Passkey**. Confirm the test **shortcode** there too (174379 is the usual sandbox value).

**2. Set environment variables** in `api/.env` (never commit this file):

| Variable | Description |
| --- | --- |
| `MPESA_ENV` | `sandbox` or `production` |
| `MPESA_CONSUMER_KEY` | From the Daraja app |
| `MPESA_CONSUMER_SECRET` | From the Daraja app |
| `MPESA_SHORTCODE` | Business shortcode (sandbox test shortcode in development) |
| `MPESA_PASSKEY` | Passkey that matches the shortcode |
| `MPESA_CALLBACK_BASE_URL` | Public `https` address of this API, no trailing slash |
| `MPESA_CALLBACK_SECRET` | Long random string used in the callback URL |

Generate a secret:

```bash
node -e "console.log(require('crypto').randomBytes(24).toString('hex'))"
```

**3. Expose the callback during development.** Safaricom cannot reach `localhost`. Use a tunnel, for example:

```bash
ngrok http <api-port>
```

Put the `https` address in `MPESA_CALLBACK_BASE_URL` and restart the API. A free tunnel address changes every time the tunnel restarts, so update the variable each time.

**4. Run the migration**

```bash
cd api
npx prisma migrate dev --name add_fine_payments
npx prisma generate
```

### API reference

All routes except the callback need `Authorization: Bearer <JWT>`.

#### `POST /fine-payments`

Starts a payment for the logged-in patron.

Request:

```json
{ "borrowRequestId": 12, "phone": "0712345678" }
```

`phone` accepts `07…`, `01…`, `+254…` and `254…` formats.

Response `201`:

```json
{ "id": 5, "status": "PENDING", "message": "Success. Request accepted for processing" }
```

The `message` text comes from Safaricom and can differ.

| Status | Reason |
| --- | --- |
| `400` | Invalid body or phone number |
| `404` | Borrow request not found, or it belongs to another patron |
| `409` | The request is not returned, has no fine, the fine is already paid, or a payment is already in progress |
| `502` | Safaricom rejected the request or could not be reached |
| `500` | M-Pesa environment variables are missing |

A new attempt is blocked for 2 minutes while an earlier attempt is still `PENDING`.

#### `GET /fine-payments/:id`

Returns the state of one payment. Only the patron who started it can read it.

```json
{ "id": 5, "status": "SUCCESS", "amount": 80, "resultDesc": "The service request is processed successfully." }
```

Poll every 3 to 5 seconds. Stop when `status` is `SUCCESS` or `FAILED`, or after about 2 minutes.

#### `POST /fine-payments/callback/:secret`

Called by Safaricom, not by the client. There is no JWT. A wrong `secret` returns `404`. A valid call always answers `200` with `{ "ResultCode": 0, "ResultDesc": "Accepted" }` so Safaricom does not retry. Errors while processing are logged on the server.

#### `GET /admin/fine-payments`

Librarian only (`401` without a token, `403` for patrons). Lists payment attempts, newest first, with the patron, the book, the amount, the M-Pesa receipt code and a masked phone number.

| Query parameter | Meaning |
| --- | --- |
| `status` | `PENDING`, `SUCCESS` or `FAILED` (anything else returns `400`) |
| `page`, `limit` | Pagination (default 10 per page, maximum 100) |

The response is `{ data, meta }`. `meta` has `total`, `page`, `limit` and `totalPages`, plus `collected`, the total of all successful payments regardless of the active filter.

### Security notes

- **The server sets the amount.** The client sends only an ID and a phone number.
- **Ownership check.** A patron can only pay and read their own payments.
- **Callback checks.** Safaricom does not sign callbacks, so the API checks three things: the secret in the URL, a matching pending `checkoutRequestId`, and that the paid amount (when Safaricom reports one) equals the amount requested.
- **Safe to repeat.** Updates only apply to rows that are still `PENDING`, so a repeated callback or status check changes nothing.
- **Phone numbers are masked for librarians.** The admin route returns numbers such as `2547***678`; full numbers never leave the server.
- **Secrets.** Keep all `MPESA_*` values out of git and out of logs. Do not paste them into chat or issue trackers.

### Trying a payment

1. Create a returned borrow request with a fine (approve it, then return it after the due date).
2. Log in as that patron and copy the JWT.
3. `POST /fine-payments` with a Safaricom number you own.
4. Check that a `FinePayment` row exists with status `PENDING` and a `checkoutRequestId`.
5. Complete the PIN prompt, then `GET /fine-payments/:id`. Expected: `SUCCESS`, and `finePaidAt` is set on the borrow request.
6. Repeat and cancel the prompt. Expected: `FAILED`, and `finePaidAt` stays empty.
7. `POST /fine-payments/callback/wrong-secret`. Expected: `404`.
8. Try another patron's request, a request with no fine, and an already-paid fine. Expected: `404` or `409`.
9. As a librarian, `GET /admin/fine-payments`. Expected: the payments with masked phone numbers and `meta.collected`.

### Troubleshooting

| Symptom | Likely cause |
| --- | --- |
| `500 Payments are not configured` | A `MPESA_*` variable is missing in `api/.env`, or the API was not restarted |
| `502` when starting a payment | Wrong consumer key, secret, passkey or shortcode; check the API console log for Safaricom's response |
| Payment stays `PENDING` | Callback not arriving (tunnel down or address changed). The status route checks Safaricom after 20 seconds |
| Callback returns `404` | Secret in the callback URL does not match `MPESA_CALLBACK_SECRET` |
| `409 payment already in progress` | Wait about 2 minutes or finish the open prompt |

### Going live

The sandbox only simulates payments. For real money:

- Apply for production access through the Daraja portal and use your own production shortcode, passkey and credentials.
- Set `MPESA_ENV=production`.
- Use a permanent public `https` address for `MPESA_CALLBACK_BASE_URL`, not a tunnel.
- Check Safaricom's current go-live requirements on the Daraja portal, since they can change.

### Code layout

```
api/src/fine-payments/
├── dto/start-fine-payment.dto.ts          request validation
├── mpesa.service.ts                       Daraja calls only (token, STK Push, STK query)
├── fine-payments.service.ts               payment rules and database updates
├── fine-payments.controller.ts            patron routes and the callback secret check
├── admin-fine-payments.controller.ts      librarian payment list
└── fine-payments.module.ts
```

## Frontend (client)

React + Vite single-page app. Patrons browse and search the catalog, keep a reading list, request books, book spaces and pay fines; librarians manage requests, bookings and payments.

### Features
- Responsive book grid with live (debounced) search, genre filter and sort control
- Book detail pages with their own URLs
- Reading list that persists in the browser and merges into the account on login
- Registration, login and protected pages
- Borrow requests, space booking, and "My requests" / "My bookings" pages
- Librarian pages for requests, bookings and fine payments
- Pay fines with M-Pesa
- Loading skeletons, error messages with retry, and empty states
- Book reviews and star ratings: average and breakdown on each book, stars on catalog cards, a "Top rated" sort, and a review form for patrons who have returned the book

### Tech stack
- React (Vite) for the UI
- React Router for page navigation
- Axios for API requests
- Tailwind CSS v4 for styling

### Running the client

Setup steps are in [Getting started](#run-the-client). The API address is read from `VITE_API_URL` in `client/.env`.

The API must allow cross-origin requests (`app.enableCors()` in `api/src/app.setup.ts`), because the client and API run on different origins.

### Routes

| Path | Page | Access |
|---|---|---|
| `/` | `HomePage` (catalog) | Public |
| `/books/:id` | `BookDetail` | Public |
| `/reading-list` | `ReadingListPage` | Public |
| `/login` | `LoginPage` | Public (logged-in users are redirected) |
| `/register` | `RegisterPage` | Public (logged-in users are redirected) |
| `/book-space` | `SpaceBookingPage` | Requires login |
| `/my-requests` | `MyRequestsPage` | Requires login |
| `/my-bookings` | `MyBookingsPage` | Requires login |
| `/admin` | Redirects to `/admin/requests` | Librarians only |
| `/admin/requests` | `AdminBorrowRequestsPage` | Librarians only |
| `/admin/bookings` | `AdminBookingsPage` | Librarians only |
| `/admin/payments` | `AdminPaymentsPage` | Librarians only |
| `*` | Not found | Public |

`<BrowserRouter>` wraps the app in `client/src/main.jsx`, and the routes are declared in `client/src/App.jsx`. Navigation uses `<Link>` so the page changes without a full browser reload.

### Folder structure
```
client/src/
  main.jsx                entry point, wraps App in BrowserRouter
  App.jsx                 providers, navbar and route definitions
  api/client.js           shared axios instance (base URL, auth header)
  context/
    AuthContext.jsx       session state: token, user, login, logout
    ReadingListContext.jsx  reading list reducer, persistence, guest merge
  pages/                  one component per route
  components/             BookGrid, BookCard, SearchBar, Navbar, ProtectedRoute, FormField, ...
  utils/
    authStorage.js        safe session storage and JWT expiry helpers
    apiErrors.js          API error to message mapping
    dates.js              library-time date and time formatting
    sorting.js            catalog sort options
```

### API client

All requests go through a shared axios instance in `client/src/api/client.js`. Its base URL comes from `VITE_API_URL`, so switching between local and deployed APIs only needs a change to `client/.env`. Restart the dev server after editing `.env`. While a user is logged in, a request interceptor adds the `Authorization: Bearer <token>` header to every request.

### Components

| Component | Purpose |
|---|---|
| `BookCard` | Displays one book (genre, title, author, year, copies) and links to its detail page. Receives the book as a `book` prop and does no data fetching itself. The card handles optional data: if a book has no published year or genre, the card still renders cleanly. It also has a toggle button to add or remove the book from the reading list |
| `BookGrid` | Fetches `GET /books` (optionally filtered by `genreId` and `search`) and renders a responsive grid of `BookCard`s. Handles loading, error (with retry) and empty states. |
| `SearchBar` | Controlled text input that **debounces** typing: it waits until the user pauses (400 ms by default) before calling its `onSearch` prop, so one search produces one API request instead of one per keystroke. |
| `GenreFilter` | Dropdown of genres loaded once from `GET /genres`. A controlled component: the selected value and change handler come from its parent. Degrades to a disabled "Genres unavailable" select if the request fails. |
| `SortControl` | Dropdown for ordering the catalog by title or author, ascending or descending. A controlled component whose options come from `client/src/utils/sorting.js`. |
| `BookCardSkeleton` | Grey placeholder with the same layout and dimensions as `BookCard`, shown while books load. |
| `BookDetail` (page) | Reads `id` from the URL with `useParams()`, fetches `GET /books/:id` and shows the full record: genre, title, author, published year, ISBN, copies and date added. |
| `Navbar` | Navigation on every page: catalog, reading list with a live count badge, booking, login state, and the patron and librarian links |
| `ProtectedRoute` | Redirects to `/login` when there is no session; otherwise renders its children |
| `AdminRoute` | Wraps `ProtectedRoute` and shows "Librarians only" to logged-in users who are not librarians |
| `AdminTabs`, `Pagination` | Shared pieces of the admin pages: the section tabs and the previous/next controls |
| `FormField` | Label, input (or select) and error or hint text, with accessibility attributes, shared by the forms |
| `PayFine` | Phone form, polling and result messages for paying a fine with M-Pesa |
| `StarRating` | Read-only stars that handle decimal averages (4.5 fills nine tenths of the row) using clipped overlapping rows, with an accessible label |
| `StarInput` | Star picker built from visually hidden radio buttons, so it works with the keyboard and screen readers |
| `BookReviews` | The reviews section on the book page: average, 1 to 5 breakdown, paginated review list, and edit, delete or moderator-delete actions |
| `ReviewForm` | Create or edit a review, with validation and server error messages |

### Catalog

#### Book detail page

`BookDetail` fetches its own data from the id in the URL, so detail pages work from bookmarks, shared links and page refreshes. It handles four states:

| State | When | What the user sees |
|---|---|---|
| Loading | Request in flight | Skeleton placeholders (see Skeleton loading) |
| Not found | API responds `404` (or `400` for a non-numeric id) | "Book not found" |
| Error | Server unreachable or `5xx` | A message and a **Try again** button |
| Ready | Book received | Full book details |

The page tracks these with a single `status` value, so it can only be in one state at a time. Optional fields (ISBN, published year) show a dash when missing. The effect depends on `id`, so the page re-fetches if the URL changes.

#### Data fetching and UI states

`BookGrid` loads books with `useEffect`, re-fetching whenever `genreId` or `search` changes. Each request is cancelled with an `AbortController` when a newer one starts, so a slow earlier response can never overwrite newer results.

| State | What the user sees |
|---|---|
| Loading | Skeleton placeholders (see Skeleton loading) |
| Error | A message that depends on the failure (server error or unreachable server) and a **Try again** button |
| Empty | "No books match your search." when filters are active, or "The catalog is empty." |
| Success | A responsive grid (1, 2 or 3 columns) of book cards, keyed by book id |

The API paginates results (default 10 per page), so the client requests the maximum page size of 100.

#### Debounced search

`SearchBar` keeps the typed text in its own state so the input stays responsive, and reports it to the parent only after the user stops typing. It does this with `setTimeout` inside a `useEffect`; the effect's cleanup function calls `clearTimeout`, so each new keystroke cancels the previous pending timer. This avoids a request on every keystroke and prevents flickering results. The search matches book titles or authors (case-insensitive) on the backend.

#### State management

`HomePage` owns the shared filter state (`search`, `genreId` and the sort order) and composes the four pieces of the catalog:

- `SearchBar` reports the debounced search text up through `onSearch`
- `GenreFilter` reports the selected genre up through `onChange`
- `SortControl` reports the chosen sort order up through `onChange`
- `BookGrid` receives the values as props and re-fetches `GET /books` when the search or genre changes

Keeping this state in their common parent ("lifting state up") means the grid and the controls can never disagree. The search and genre filters are sent to the API as query parameters (`genreId`, `search`) and combined server-side.

Known limitation: filters live in component state, so they reset when navigating to a book and back.

#### Sorting (stretch)

Sorting happens **in the browser**: `BookGrid` already loads the full result set (up to the API's page-size maximum of 100), so changing the sort re-orders the loaded books without a new request. `sortBooks()` in `client/src/utils/sorting.js` sorts a copy of the array (never the React state itself), compares text with `localeCompare` so capitalization and accents are handled, and breaks ties by title.

Known limitations:
- If the catalog grew beyond one page of results, sorting would need to move to the server (a `sortBy` query parameter), otherwise it would only order the current page.
- Authors are stored as a single "First Last" string, so author sorting orders by first name.

#### Skeleton loading (stretch)

While data loads, `BookGrid` and `BookDetail` show **skeleton placeholders** instead of a plain "Loading…" message. The skeletons copy the layout and size of the real content, so nothing jumps when the data arrives, and they make the wait feel shorter.

Accessibility:
- Placeholder shapes are hidden from assistive technology (`aria-hidden`), and a visually hidden "Loading…" message inside a `role="status"` region is announced instead.
- The pulse animation uses Tailwind's `motion-safe:` variant, so it is disabled for users who have enabled "reduce motion" in their system settings.

### Reading list, authentication and booking

#### Reading list context

`client/src/context/ReadingListContext.jsx` provides the reading list to the whole app through React Context, and `App.jsx` wraps the layout and routes in `<ReadingListProvider>`.

State changes go through a reducer that handles three actions:

| Action | Effect |
|---|---|
| `ADD_BOOK` | Adds a book (ignored if that id is already in the list) |
| `REMOVE_BOOK` | Removes the book with the given id |
| `CLEAR_LIST` | Empties the list |

Components use the `useReadingList()` hook, which exposes `books`, `count`, `isInList(id)`, `addBook`, `removeBook` and `clearList`.

**Persistence:** the list is saved to `localStorage` whenever it changes and restored when the app starts. Guests use the key `readingList`; logged-in users use `readingList:user:<id>` (see "Guest list merge" below). Loading is defensive: invalid or corrupted data produces an empty list instead of an error, and storage failures (full or blocked storage) do not break the app.

**Design decision:** only a small snapshot of each book is stored (`id`, `title`, `author`, genre name). This lets the reading list render without extra API calls, at the cost of showing the details as they were when the book was added.

#### Guest list merge (stretch)

Guests can build a reading list before they have an account. When they **log in or register**, that list is merged into their account's list: the account's existing books come first, guest books are appended, and each book appears only once. The merged list is then saved under the user's own key and the guest list is removed (only after the save succeeds, so a failed save never loses data).

| Situation | Behaviour |
|---|---|
| Guest logs in or registers | Guest list merged into the account list |
| Same book in both lists | Kept once |
| User logs out | Provider switches back to the (empty) guest list; the account list stays stored for next login |
| Page reload while logged in | Starts from the user's own list |
| Two different accounts in one browser | Each has a separate list |

`ReadingListProvider` reads the current user from `AuthContext` (so `AuthProvider` must wrap it) and switches lists with a `SET_LIST` action when the user changes. The switch happens during render rather than in an effect, so the list and storage key always change together and one user's list can never be written into another's storage.

**Limitation:** lists are stored per user id in this browser's `localStorage`, not on the server, because the API has no reading-list endpoint. A list does not follow the user to another device. Persisting it server-side would need a backend endpoint (for example `GET` and `PUT /users/me/reading-list`).

#### Reading list interface

| Where | What it does |
|---|---|
| `BookCard` | A toggle button adds or removes the book. The whole card still links to the detail page |
| `BookDetail` | The same toggle on the book's page |
| `/reading-list` (`ReadingListPage`) | Lists saved books with links, a **Remove** button per book and a **Clear all** button (with a confirmation prompt) |
| `Navbar` | Shows the live count, updated by any of the above |

All of them use `useReadingList()`, so they stay in sync without passing props.

**Accessible card design:** `BookCard` uses a "stretched link" (the title link covers the whole card with a pseudo-element) so that the card is fully clickable without nesting a button inside a link, which would be invalid HTML. Toggle buttons use `aria-pressed` and descriptive labels.

The reading list is stored per browser (`localStorage`), so it is not shared across devices.

#### Navbar

`client/src/components/Navbar.jsx` is rendered on every page inside `App.jsx`. It reads `count` from `useReadingList()` and shows it as a badge on the **Reading list** link, so the number stays in sync with the list without any props being passed down. The current page's link is highlighted with `NavLink`, and the badge is also announced to screen readers ("3 books saved").

Because the navbar needs the reading list, it must be rendered inside `<ReadingListProvider>`.

Logged-in users also see **My requests** and **My bookings** links, and librarians see an **Admin** link.

#### Borrow requests from the reading list

On `/reading-list`, a logged-in patron can send a borrow request for every saved book (`POST /borrow-requests`, one request per book). Guests see **Log in to request** and are brought back to the list after logging in, where their guest list is merged into their account.

Requests are sent with `Promise.allSettled`, so each book gets its own result: books that were requested leave the list, while books that failed (for example a duplicate request) stay, with the server's reason shown next to the title. The user id is never sent; the API reads it from the JWT. A `401` response (expired or rejected token) logs the user out.

#### My requests and my bookings

Logged-in patrons see two extra navbar links:

| Link | Page | Shows |
|---|---|---|
| **My requests** | `MyRequestsPage` | Borrow requests with status (`Pending`, `Approved`, `Rejected`, `Returned`), due and return dates, an **Overdue** badge, any fine, and the librarian's note |
| **My bookings** | `MyBookingsPage` | Upcoming bookings (with a **Cancel booking** button) and past or cancelled ones |

Both pages load the caller's own data (`GET /borrow-requests/mine` and `GET /bookings/mine`), so a patron can never see another person's records. Whether a booking is "upcoming" or "completed" is calculated from its end time rather than stored. Cancelling uses `PATCH /bookings/:id/cancel` and updates the page from the server's response, freeing the slot for others. Booking times are displayed in library time (`Africa/Nairobi`).

#### Authentication state

`client/src/context/AuthContext.jsx` keeps the logged-in session in React state and mirrors it to `localStorage` (keys `token` and `user`), so it survives a page refresh. Components use the `useAuth()` hook, which exposes `token`, `user`, `isAuthenticated`, `login(token, user)` and `logout()`.

| Piece | Responsibility |
|---|---|
| `utils/authStorage.js` | Safe reads and writes of the session, and JWT expiry helpers |
| `AuthContext` | Shares the session with the app; `login()` stores the JWT, `logout()` clears it |
| `api/client.js` | A request interceptor adds `Authorization: Bearer <token>` to every request while logged in |
| `Navbar` | Shows **Log in / Register**, or the user's name and **Log out**, and updates instantly |

**Session expiry:** the API issues tokens that last one hour. The client reads the token's `exp` claim, discards expired tokens when the app loads, and logs the user out automatically when the token expires. This is only a convenience: the server always verifies the token itself.

**Provider order:** `AuthProvider` wraps `ReadingListProvider` in `App.jsx`, so the reading list can use the logged-in user.

**Security note:** the JWT is stored in `localStorage`, which JavaScript on the page can read, so a cross-site scripting (XSS) flaw could expose it. `httpOnly` cookies are the usual production alternative.

#### Login page

`client/src/pages/LoginPage.jsx` is a controlled form (email and password held in React state) that posts to `POST /auth/login`. On success it passes the returned JWT and user to `AuthContext.login()`, which stores them in `localStorage` and updates the whole app; the page then redirects to wherever the user was heading (or `/`).

| Failure | Message shown |
|---|---|
| Wrong credentials (`401`) | "Invalid email or password." (same message for unknown emails and wrong passwords, so the form does not reveal which accounts exist) |
| Too many attempts (`429`, from the API's rate limit of 5 logins per minute) | "Too many attempts. Please wait a minute and try again." |
| Server unreachable | "Could not reach the server..." |

Other details:
- The submit button is disabled while the request is in flight, to prevent double submissions.
- A logged-in user who visits `/login` is redirected away.
- API error handling is shared with the registration form through `client/src/utils/apiErrors.js`.
- The password is only held in component state and sent to the API; it is never stored in the browser.

#### Register page

`client/src/pages/RegisterPage.jsx` is a controlled form (name, email, password, confirm password) that posts to `POST /auth/register`. Because the API returns the same `{ accessToken, user }` response as login, a new user is logged in immediately through `AuthContext.login()` and redirected.

**Client-side validation** runs on submit and shows a message under each invalid field, then moves focus to the first one. It mirrors the API's rules (name required, valid email, password of 8 to 72 characters) and adds a confirm-password match check that never leaves the browser. The form uses `noValidate` so messages are consistent across browsers. This is a convenience only: the server validates everything again.

| Case | Behaviour |
|---|---|
| Duplicate email (`409`) | Shown under the email field |
| Other API or network errors | Shown in a general error box |
| Submitting | Button is disabled to prevent duplicate accounts |

Accounts created through the form always have the `PATRON` role; librarian accounts are promoted directly in the database, so users can never choose their own role. Fields are linked to their error messages with `aria-describedby` for screen reader users.

#### Protected routes

`client/src/components/ProtectedRoute.jsx` wraps pages that need a logged-in user. If there is no token in `AuthContext` it redirects to `/login` (using `replace`, so Back does not loop), passing the requested location in router state; otherwise it renders its children. After logging in or registering, the user is sent to the page they originally asked for. The [Routes](#routes) table shows which pages require login.

Because the guard reads the session from context, it reacts immediately to logging out or to the token expiring.

**Security note:** `ProtectedRoute` only controls which screens are shown. It cannot prevent someone from editing their own browser storage, so the API must (and does) verify the JWT on every protected endpoint with its own guards. The client-side check improves the experience; the server-side check provides the security.

#### Space booking form

`client/src/pages/SpaceBookingPage.jsx` (login required) is a controlled form with a **space dropdown** and **date**, **start time** and **end time** inputs. The spaces are loaded from `GET /spaces`, and submitting sends `POST /bookings`.

Client-side validation (shown under each field) mirrors the API's rules for fast feedback: required fields, today up to 30 days ahead, opening hours 08:00 to 20:00, a start time that has not passed, and a duration of 30 minutes to 4 hours. The server enforces the same rules itself, and is the final authority on conflicts: a `409` (the space is already booked) is shown under the start time field with the server's message.

**Time zones:** the times entered are library times, so they are sent with the library's fixed `+03:00` offset (Kenya has no daylight saving), and confirmations are displayed in `Africa/Nairobi` regardless of the browser's time zone. An expired or rejected token (`401`) logs the user out.

#### Shared form field

`client/src/components/FormField.jsx` renders a label, an input (or a select, via `as="select"`) and its error or hint text, with `aria-invalid` and `aria-describedby` wired up for accessibility. It is used by the registration, booking and admin filter forms.

### Reviews and ratings (advanced feature)

On a book's page, everyone sees the average, the review count, a bar chart of 1 to 5 star counts and the list of reviews (five at a time, with **Show more reviews**). What the write area shows depends on who is looking:

| Visitor | Sees |
|---|---|
| Logged out | A **Log in** link that returns to the same book |
| Logged in, has not returned the book | "You can review this book after you have borrowed and returned it." |
| Logged in, has returned it | The review form |
| Already reviewed | Their review marked "Your review" with **Edit** and **Delete** |
| Librarian | **Delete (moderator)** on every review |

After posting, editing or deleting, the page refetches, and the header rating updates immediately because `BookReviews` reports its summary up to `BookDetail`. Catalog cards show the average and count (or "No reviews yet"), and the **Top rated** sort orders by average, then by number of reviews, with unreviewed books last. Sorting orders only the books already loaded, like the other sorts.

### Admin pages (stretch)

Librarians get an **Admin** link in the navbar with three pages, all built on the admin API routes:

| Page | Features |
|---|---|
| `/admin/requests` | Filter by status (Pending, On loan, Overdue, Returned, Rejected, All); **Approve**, **Reject** (with an optional reason shown to the patron) and **Mark returned**; shows the patron, due date and any fine; paginated |
| `/admin/bookings` | Filter by space, date, status and "upcoming only"; shows who booked each space; **Cancel booking**; paginated |
| `/admin/payments` | Filter by status (All, Paid, Failed, Pending); shows the patron, book, amount, M-Pesa receipt code and time; masked phone number; total collected; paginated |

After every action the page refetches from the API, so lists, counts and pagination always reflect the server's state. The server's own error messages are shown on the affected row (for example "No copies of … are available" when approving the last copy, or a conflict when two librarians act on the same request).

**Access control:** `AdminRoute` wraps `ProtectedRoute` and shows "Librarians only" to logged-in users who are not librarians. This is a usability feature only: the API verifies the role from the signed JWT on every admin request (`403` otherwise), so editing the role in browser storage reveals the page but not any data. The role comes from the user object saved at login, so a newly promoted librarian must log in again.

### Paying fines in the UI (stretch)

On **My requests**, a returned book with an unpaid fine shows a **Pay fine** button. The patron enters a Safaricom number and approves the M-Pesa prompt on their phone. The page then shows **Paid** automatically. The API side is described in [Fine payments with M-Pesa](#fine-payments-with-m-pesa).

| Step | What happens |
|---|---|
| Start | The form sends only the request ID and phone number to `POST /fine-payments`; the server reads the fine amount from the database, never from the browser |
| Wait | The page polls `GET /fine-payments/:id` every 4 seconds for up to 2 minutes; the server also asks Safaricom directly if the callback is slow |
| Finish | On `SUCCESS` the list reloads and the fine shows **Paid**; on `FAILED` the form returns with the reason so the patron can try again |

The fine is marked paid only after Safaricom confirms the payment, so a cancelled prompt or wrong PIN leaves it unpaid. The phone number is checked in the browser for a quick message and again on the server.

## Testing

The API has two layers of automated tests, both run by Jest. Neither needs a database, a network connection or any secrets, because Prisma is replaced by a mock (and M-Pesa by a pair of stubs in the end-to-end layer).

```bash
cd api
npm test            # unit tests, 231 tests in 10 suites
npm run test:e2e    # end-to-end tests, 220 tests in 6 suites
npm run test:cov    # unit tests with a coverage report
```

Node 24.9 or newer is required. Nest 12 ships as ES modules, which Jest can only load on those versions.

| Layer | What it does | Why |
|---|---|---|
| Unit tests (`src/**/*.spec.ts`) | Call one service, guard or function directly with a mocked Prisma | Pin down each business rule, including the exact boundaries |
| End-to-end tests (`test/*.e2e-spec.ts`) | Send real HTTP requests through the whole application: routes, guards, validation, JWT. Only Prisma and M-Pesa are replaced | Catch wiring mistakes, such as a missing guard or a validation rule that is not switched on |
| CI (`.github/workflows/ci.yml`) | Runs both layers and both builds on Node 24 on every push | Nothing reaches `main` without a green run |
| Manual | Postman collection, concurrent requests, the Daraja sandbox | Things a mock cannot prove |

### Unit tests

| Test file | Covers |
|---|---|
| `auth/roles.guard.spec.ts` | Role checks: allowed, forbidden, missing user, routes with no role requirement |
| `auth/auth.service.spec.ts` | Registration (hashed passwords, duplicate emails, role forced to patron) and login (same error for unknown email and wrong password) |
| `borrow-requests/fine-calculator.spec.ts` | On-time returns, boundary cases (exactly on time, 1 ms late, exactly one day late, one day and an hour late), larger delays, rate scaling, invalid input |
| `borrow-requests/borrow-requests.service.spec.ts` | Status transitions, stock limit on approval, fines on return, duplicate requests, concurrent changes |
| `bookings/booking-rules.spec.ts` | Opening hours in library time, duration limits, midnight crossing, day ranges, advance booking window |
| `bookings/bookings.service.spec.ts` | Overlap detection (including back-to-back slots), validation, who may cancel |
| `reviews/reviews.service.spec.ts` | Review eligibility, one review per book, ownership, moderation, rating maths |
| `fine-payments/fine-payments.service.spec.ts` | Starting a payment, the M-Pesa callback, amount checks, replays, late successes, masked phone numbers |
| `fine-payments/fine-payments.controller.spec.ts` | The callback secret: wrong, prefix-only, different length and unset secrets are all refused |
| `app.controller.spec.ts` | The greeting and the health response |

Shared helpers live in `api/test/helpers/`: `prisma-mock.ts` (a stand-in for `PrismaService` that also supports interactive transactions) and `clock.ts` (freezes the date so time-based rules behave the same on every run).

### End-to-end tests

| Test file | Covers |
|---|---|
| `app.e2e-spec.ts` | The app starts with its real modules and no database; the protected root route |
| `auth.e2e-spec.ts` | Registration and login validation, the login rate limit (the sixth attempt in a minute gets `429`), expired, forged and unsigned tokens, and a patron editing their own token to claim the librarian role |
| `roles.e2e-spec.ts` | A table listing every route and who may call it. Each route is called as a visitor, a patron and a librarian. A completeness test reads the app's real controllers and fails if a route exists that is not in the table, so a new route cannot ship without someone deciding who may call it |
| `bookings.e2e-spec.ts` | Overlapping, back-to-back and cross-day bookings, booking rule violations, cancel permissions, and releasing a cancelled slot |
| `borrow-review.e2e-spec.ts` | The advanced feature end to end: request, approve, return, then review. Covers the stock limit, fines from a moving clock, who may review, duplicates, ownership and librarian moderation |
| `health.e2e-spec.ts` | `GET /health` needs no login and makes no database calls |

The e2e tests also check that the server owns the sensitive fields: the user, status and amounts come from the token and the database, never from the request body.

### Coverage

`npm run test:cov` prints the full report for the unit tests (59% of lines overall). The files that carry the highest risk (security checks, money and booking rules) are covered as follows:

| File | Lines | Branches |
|---|---|---|
| `auth/auth.service.ts` | 100% | 87.5% |
| `auth/roles.guard.ts` | 100% | 90% |
| `auth/jwt-auth.guard.ts` | 100% | 100% |
| `bookings/booking-rules.ts` | 100% | 100% |
| `bookings/bookings.service.ts` | 100% | 97.1% |
| `borrow-requests/fine-calculator.ts` | 100% | 100% |
| `borrow-requests/borrow-policy.ts` | 100% | 100% |
| `borrow-requests/borrow-requests.service.ts` | 100% | 97.2% |
| `fine-payments/fine-payments.service.ts` | 100% | 95.1% |
| `fine-payments/fine-payments.controller.ts` (callback secret check) | 90.9% | 86.7% |
| `reviews/reviews.service.ts` | 100% | 94.6% |

The overall figure is lower because some files are not unit tested at all:

- The books, genres and users services are plain CRUD, and the M-Pesa HTTP client (`mpesa.service.ts`, 7.5%) makes real network calls.
- Controllers, `jwt.strategy.ts`, `auth.controller.ts` and `app.setup.ts` show 0% in this report because only the end-to-end tests run them. The e2e suites are not part of the coverage report.

A single overall number says little, so the table names the files that matter.

### Bugs the tests found

Writing the fine payment tests exposed two real bugs in `fine-payments.service.ts`, which were fixed together with the tests that pin them down:

- A successful payment was marked `FAILED` when Safaricom's callback omitted the `Amount` field. The missing value became `NaN`, which failed the amount check.
- A success callback that arrived after a payment had already been marked `FAILED` was thrown away, so a patron could be charged while the fine stayed unpaid. A late success is now recorded. A payment rejected for a wrong amount is never overturned.

### Checked manually

These need a real database or real network, so they are not automated:

- **Two requests at the same moment.** The row lock in the booking and approval transactions was checked with two concurrent `curl` calls against Postgres. A mock has no locks, so the automated tests only prove that the service asks for the lock.
- **Fine payments.** The STK Push and callback flow was tested against the Daraja sandbox (see [Trying a payment](#trying-a-payment)).
- **Every endpoint.** `docs/postman_collection.json` has a request for each route, including the failure cases.
- **The client.** `npm run build` inside `client` checks that it compiles. There are no automated client tests.

### Continuous integration

`.github/workflows/ci.yml` runs on every push. The API job installs dependencies, generates the Prisma client, then runs the unit tests, the end-to-end tests and the build. The client job runs the build. The `main` branch requires a pull request with both checks passing.


## Deployment

| Part | Host | URL |
|---|---|---|
| API | Render web service | <https://library-management-system-4l4k.onrender.com> |
| Client | Render static site | <https://library-management-system-frontend-l5xa.onrender.com> |
| Database | Supabase PostgreSQL | Private (the connection string lives in Render's environment settings) |

Pushes to `main` redeploy both services after CI passes. The API uses `GET /health` as its health check. Build commands, environment variables, the migration step and the issues met while deploying are in [DEPLOYMENT.md](DEPLOYMENT.md).

## Known limitations

- Reading lists are stored per user in the browser's `localStorage`, not on the server, so they do not follow a user to another device.
- The JWT is stored in `localStorage` (readable by any script on the page); `httpOnly` cookies are the usual production alternative.
- Client-side checks (route protection, form validation) are conveniences. The API verifies tokens and validates input itself.
- Catalog filters reset when navigating away and back. Sorting happens in the browser, so it would need to move to the server if results were paginated.
- Booking times use a fixed `+03:00` offset, which is correct for Kenya (no daylight saving) but not for zones that have it.
- Double-booking and last-copy protection use a row lock inside a transaction. A database-level exclusion constraint would be stronger but cannot be expressed in the Prisma schema.
- Fine payments were tested against the Daraja **sandbox** only. Safaricom does not sign callbacks, so a stronger design would confirm each callback with an STK Query. A payment stays `PENDING` until the callback arrives or the patron's page checks its status, so abandoned attempts can remain pending; a scheduled job that checks stale pending payments would be a sensible next improvement.
- The database connection currently sets `ssl: { rejectUnauthorized: false }`, which skips certificate verification. Acceptable while learning; a production deployment should verify the certificate.
- Only patrons with a returned loan can review a book, so a brand-new catalog has no reviews until loans are returned. There is no "report this review" flow; librarians moderate by deleting.
- The "Top rated" sort orders only the books already loaded in the catalog, not the whole database.
- A login token stays valid until it expires (one hour), even if the account is deleted or its role changes, because the role is read from the token rather than the database.
- CORS allows every origin (`app.enableCors()`). Restricting it to the client's address would be a sensible hardening step.
- The M-Pesa callback secret is part of the URL, so it can appear in hosting logs. Rotate it if logs are shared.
- The automated tests replace Prisma with a mock, so they do not check the SQL, the migrations or the row locks. Those are covered by the manual checks listed under [Testing](#testing). The API's response shapes for fields hidden by `select` (for example that reviews never show email addresses) are checked by hand, not by the e2e tests.
- Unit tests cover the services that carry the main risks. The books, genres and users services, the M-Pesa HTTP client and the whole client have no automated tests.
- Free hosting instances sleep when idle, so the first request after a quiet period can take close to a minute, and a payment callback can arrive while the API is waking up.
