# Workform V3 | Banani, Dhaka

## Run on Windows 10 or 11 x64

1. Stop any earlier Workform server with Ctrl+C. Keep the old folder if you need older bookings. V3 starts a fresh database.
2. Install the Windows x64 installer for [Node.js 24 LTS](https://nodejs.org/) including npm. Keep the default PATH option.
3. Right-click the ZIP, choose **Extract All**, and open the extracted Workform-V3 folder in a writable location such as your Documents folder.
4. Double-click **Start-Workform.cmd**. Stay online while npm installs packages and the database helper downloads the MongoDB 7.0.24 server. This may take several minutes. No Python, Blender or separate database installation is required for the default setup.
5. Keep the terminal open. Once it prints Workform V3 ready, open http://127.0.0.1:4173/ in Chrome or Edge if the browser did not open automatically.
6. Click **Sign in**, choose a role and click **Sign in** again. The local demo account fields fill automatically. To switch roles, click your profile and sign out. For simultaneous role testing use different browser profiles, since regular tabs share a login.
7. Press Ctrl+C in the terminal to stop. Use the same launcher next time. Data stays in workform-data and you sign in again after each server restart.

| Portal | Local email | Demo password |
| --- | --- | --- |
| Customer | customer@workform.test | Workform3! |
| Reception | reception@workform.test | Workform3! |
| Admin | admin@workform.test | Workform3! |

## Try the office

- Drag to orbit, Shift-drag to pan, scroll to zoom and use the reset control to refit the office. Use Floor plan for an overhead view. Click a desk or marker for its reservation card. The 12 desks each have their own schedule. All spaces also offers a list.
- Customers can register, reserve a desk or private office for 1, 3, 7 or 30 consecutive days, or book a meeting room or focus pod by the hour. Check the date and total before confirming. Times use Dhaka time, 8 AM to 8 PM. Prices use BDT.
- Open your bookings to view reservations, cancel eligible unpaid bookings and print receipts. For a check-in demo, book today during opening hours. Select reception to request assistance.
- Reception staff can open Floor to book a walk-in with a guest name and email. An existing customer's email links the booking to their account. Use Bookings for check-in, recording collected funds and checkout. Use Visitors to log arrivals and departures, and Requests to handle assistance. Checking out before the last day keeps the remaining pass.
- Admin has reception access plus Overview for occupancy and collections, Spaces for names and availability, Pricing for rates and member discounts, and People for accounts and membership. Closing a space blocks new reservations and leaves prior reservations intact.
- Cash, bKash, Nagad and card entries record funds already collected outside Workform. No payment gateway, emails or bank transfers are connected.

## Command Prompt alternative

Open the folder containing package.json in File Explorer, type cmd in the address bar and press Enter. Run each line separately.

~~~bat
npm ci
npm start
~~~

The compiled frontend is included. After changing React or model files, stop the server and run these commands.

~~~bat
npm run build
npm start
~~~

Run npm test for isolated local database and Three.js tests. The test uses a temporary directory and a simulated opening time. It requires the MongoDB binary download on first use.

## Troubleshooting

- If port 4173 is busy, stop the other server or run node server.js --port 4180 and visit http://127.0.0.1:4180/.
- If the map cannot rotate, enable graphics acceleration in Chrome or Edge and restart the browser. Without WebGL 2 the app keeps a rendered view and clickable markers. Allow the model to finish loading. Never open index.html directly.
- If MongoDB download or startup fails, check the connection, available disk space and the Microsoft Visual C++ x64 runtime. Alternatively, install MongoDB Community Server as a local service and run the following in Command Prompt after npm ci.

~~~bat
set "MONGODB_URI=mongodb://127.0.0.1:27017"
npm start
~~~

This uses database workform3 on that service, separate from the automatic database. Set DB_NAME to select a dedicated database. Back up workform-data only after stopping the automatic server.

## Source and scope

React, Zustand, Tailwind, React Three Fiber and Drei are in src. See src/scene.jsx for camera and picking, src/catalog.js for defaults and server.js for Express, Socket.IO and MongoDB. The optimized runtime model is public/workform.glb. The editable Blender scene in model is included as a design source. The runtime mesh uses baked vertex colors and zone names for hit testing. Replacing it requires preserving those attributes, scale and zone IDs. The two WebP views were rendered from the scene. Real-time lighting detail differs from the rendered views.

This is a local demonstration for one venue. The server binds to loopback. Use sample details only. The shared demo passwords, in-process sessions and single MongoDB document for the office are intended for local testing. Before public deployment replace demo access, implement production session management, HTTPS, abuse controls and backups, and separate records into indexed collections for growth.
