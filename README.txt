FreshMart Website — Update 7

The customer shopping site has no customer login screen. Customers can browse, add to cart, place orders, and edit their name and mobile number in the profile.

The admin dashboard includes Dashboard, Manage Products, Manage Orders, Manage Customers, Inventory, and Reports. Supabase admin sign-in is used only when Supabase is configured, to protect shared admin data. Without Supabase settings, the admin page opens in preview mode with browser-local demo data.

Files: index.html is the customer website; admin.html, admin.css, and admin.js are the admin dashboard; supabase-config.js contains browser-safe project settings; supabase/schema.sql contains database rules and Realtime setup.

To enable shared orders across devices, run the SQL file in Supabase SQL Editor, create and promote an admin user as described in the SQL file, and add the Project URL and publishable key to supabase-config.js. Never put a service role or secret key in browser files.

Open both pages through VS Code Live Server from the same folder.
