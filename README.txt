FreshMart Website — Update 9

The customer site supports customer email/password sign-up and sign-in from the Profile page. Supabase Auth manages passwords; the profiles table stores the customer role, name, and mobile number. Signed-in orders are linked to the account and appear in the profile's Pending, Completed, or Cancelled group. Checkout uses profile name/mobile, removes PIN and delivery-slot fields, and includes a current-location address helper. Customers can browse without signing in.

The admin dashboard includes Dashboard, Manage Products, Manage Orders, Manage Customers, Inventory, and Reports. Admin sign-in uses Supabase Auth and requires the admin role. Order details show the delivery timeline and quick status controls. The admin page contains no demo owner credentials. Product and inventory edits are still browser-local preview data; only orders and customer profile details sync through Supabase.

Files: index.html is the customer website; admin.html, admin.css, and admin.js are the admin dashboard; supabase-config.js contains browser-safe project settings; supabase/schema.sql contains database rules and Realtime setup.

To enable shared orders and admin access, run schema.sql in Supabase SQL Editor, create and promote an admin user as described in the SQL file, and add the Project URL and publishable key to supabase-config.js. If you already ran the earlier schema, run customer-profile-setup.sql once; it adds profile fields, customer-owned order access, and allows orders without a delivery slot. Never put a service role or secret key in browser files.

Open both pages through VS Code Live Server from the same folder.
