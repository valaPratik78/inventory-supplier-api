# Start here

## 1) Backend
```bash
cd inventory-supplier-api
npm install
```
Copy `.env.example` to `.env` and set your MongoDB URI and JWT secret.
```bash
npm run dev
```

## 2) Create your first admin
Register through Postman:
`POST http://localhost:5000/api/auth/register`
```json
{"name":"Admin User","email":"admin@example.com","password":"Password123"}
```
Then in MongoDB Compass, change that user's `role` from `purchasing_staff` to `admin`. Log in again.

## 3) Frontend
Open a second terminal:
```bash
cd frontend
npm install
npm run dev
```
Vite starts at the URL shown in the terminal (usually http://localhost:5173).

Optional: create `frontend/.env` with `VITE_API_URL=http://localhost:5000/api`.

## 4) First data entry
Use Postman with `Authorization: Bearer YOUR_TOKEN`:
- POST `/api/products`: `{"name":"Silk Saree","sku":"SAR001","category":"Saree","price":2500,"lowStockThreshold":10}`
- POST `/api/locations`: `{"name":"Ahmedabad Warehouse","city":"Ahmedabad","address":"Gujarat"}`
- POST `/api/suppliers`: `{"name":"Shree Textiles","email":"supplier@example.com","phone":"9876543210","address":"Surat"}`
- POST `/api/inventory`: `{"product":"PRODUCT_ID","location":"LOCATION_ID","quantity":6}`

Use the returned MongoDB IDs in the next requests. Run `checkLowStock()` manually or wait for the hourly job to create an alert.

## 5) Notes
- Receiving a purchase order uses MongoDB transactions. Atlas supports this; a local standalone MongoDB instance does not. Use a local replica set or Atlas for this operation.
- The frontend is a starter dashboard, not a complete CRUD interface. The core backend endpoints are implemented; expand the UI with create/edit forms.
- Add a real integration-test database and broader Jest/Supertest coverage before production.
