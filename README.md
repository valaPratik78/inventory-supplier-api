# Inventory & Supplier API — E-commerce

Backend MVP for a D2C ethnic-wear brand. It tracks products, stock by warehouse, suppliers, purchase orders and low-stock alerts.

## Stack
Node.js, Express, MongoDB, Mongoose, JWT, bcrypt, node-cron, Jest and Supertest.

## Requirements
- Node.js 18+
- MongoDB local service or MongoDB Atlas connection string
- Postman (optional)

## Setup
```bash
npm install
```
Copy `.env.example` to `.env`, then set `MONGODB_URI` and a strong `JWT_SECRET`.

```bash
npm run dev
```
API default: `http://localhost:5000`

Health check: `GET /api/health`

## First admin account
Public registration creates `purchasing_staff` accounts only. To create the first admin:
1. Register an account with `POST /api/auth/register`.
2. Open MongoDB Compass and update that user's `role` field to `admin`.
3. Log in again and use the returned JWT.

This avoids allowing an unauthenticated user to self-assign admin privileges.

## Roles
- `admin`: full configuration, approval and user administration boundary (user role management can be added as a next iteration).
- `inventory_manager`: view/update inventory, receive orders, view stock summaries and alerts.
- `purchasing_staff`: manage suppliers and create/order purchase orders.

Role checks are enforced in API routes. The frontend must also hide unavailable actions, but UI hiding is not a security boundary.

## Main endpoints

| Method | Endpoint | Access |
|---|---|---|
| POST | `/api/auth/register` | Public; creates purchasing_staff |
| POST | `/api/auth/login` | Public |
| GET | `/api/auth/me` | Authenticated |
| GET/POST/PUT/DELETE | `/api/products` | Read: authenticated; write: admin |
| GET/POST/PUT/DELETE | `/api/locations` | Read: authenticated; write: admin |
| GET/POST/PUT/DELETE | `/api/suppliers` | Read: authenticated; create/update: admin or purchasing; delete: admin |
| GET/POST/PUT/DELETE | `/api/inventory` | Read: authenticated; write: admin or inventory_manager |
| GET | `/api/inventory/summary` | Admin or inventory_manager |
| GET/POST | `/api/purchase-orders` | Read: authenticated; create: admin or purchasing |
| PATCH | `/api/purchase-orders/:id/approve` | Admin |
| PATCH | `/api/purchase-orders/:id/order` | Admin or purchasing |
| PATCH | `/api/purchase-orders/:id/receive` | Admin or inventory_manager |
| PATCH | `/api/purchase-orders/:id/cancel` | Admin |
| GET | `/api/alerts/low-stock` | Authenticated |

For protected endpoints, add `Authorization: Bearer <JWT>`.

## Purchase order lifecycle
`pending → approved → ordered → received`
A pending/approved/ordered PO can be cancelled by an admin. Receiving a PO adds its item quantities to the selected location's inventory. The receive operation uses a MongoDB transaction; use a replica set (MongoDB Atlas or local replica set) for transaction support.

## Database design
- Product, Supplier, Location, User are separate collections and referenced by ObjectId.
- Inventory references Product and Location; a unique compound index prevents duplicate product-location stock rows.
- PurchaseOrder references Supplier, Location and User. Its `items` are embedded because they are line items owned by that purchase order and are normally read/updated with it.
- Product SKU and user email have unique indexes.

## Low-stock job
The cron job runs hourly by default (`LOW_STOCK_CRON=0 * * * *`). It creates/updates active alerts when stock is below the product threshold and closes alerts after stock returns to threshold. For a quick manual run in development, call `checkLowStock()` from `jobs/lowStockJob.js` in a temporary script.

## Tests
```bash
npm test
```
The included tests cover health and 404 handling. Add database-backed integration tests for login, permissions, inventory aggregation and PO receipt before production use.

## Postman
Import `postman/Inventory-Supplier-API.postman_collection.json`. Register, log in, copy the JWT into the `token` collection variable, then call protected endpoints.

## Important next steps
This is a runnable backend foundation, not a production-certified system. Before deployment:
- Add admin-only user/role management.
- Add request validation and pagination consistently to every endpoint.
- Add audit logs for inventory changes and PO transitions.
- Add integration tests with a dedicated test database.
- Add frontend role-aware navigation and forms.
- Configure secure CORS, rate limiting, HTTPS, secret management and backups.
