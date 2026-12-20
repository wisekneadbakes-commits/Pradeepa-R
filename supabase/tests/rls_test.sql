-- Run as postgres against a fresh DB with the migration applied.
\set ON_ERROR_STOP 0
insert into auth.users(id,email,raw_app_meta_data) values
 ('00000000-0000-0000-0000-00000000000a','admin@x','{"role":"super_admin","created_by_admin":true}'),
 ('00000000-0000-0000-0000-0000000000c1','custA@x','{"role":"customer","created_by_admin":true}'),
 ('00000000-0000-0000-0000-0000000000c2','custB@x','{"role":"customer","created_by_admin":true}'),
 ('00000000-0000-0000-0000-0000000000b1','prod@x','{"role":"production","created_by_admin":true}'),
 ('00000000-0000-0000-0000-0000000000d1','disp@x','{"role":"dispatch","created_by_admin":true}'),
 ('00000000-0000-0000-0000-0000000000f1','fin@x','{"role":"finance","created_by_admin":true}'),
 ('00000000-0000-0000-0000-0000000000e1','self@x','{}');
insert into customers(id,customer_code,name,customer_type) values
 ('10000000-0000-0000-0000-00000000000a','C001','Tech Park Counter','company_counter'),
 ('10000000-0000-0000-0000-00000000000b','C002','Retail Bakery B','retail');
insert into customer_users values ('10000000-0000-0000-0000-00000000000a','00000000-0000-0000-0000-0000000000c1'),
 ('10000000-0000-0000-0000-00000000000b','00000000-0000-0000-0000-0000000000c2');
insert into products(id,sku,name,category_id,default_price,gst_rate) values
 ('20000000-0000-0000-0000-000000000001','PUF-VEG','Veg Puff',3,20,5),
 ('20000000-0000-0000-0000-000000000002','BRW-CHO','Choco Brownie',5,40,18);
insert into customer_products(customer_id,product_id,price) values
 ('10000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001',18),
 ('10000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000001',19),
 ('10000000-0000-0000-0000-00000000000b','20000000-0000-0000-0000-000000000002',38);

\echo '--- self sign-up profile is inactive customer'
select role, is_active from profiles where email='self@x';

\echo '=== CUSTOMER A ==='
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false);
\echo 'customers visible (expect 1: C001)'
select customer_code from customers;
\echo 'products table direct (expect 0 rows)'
select count(*) from products;
\echo 'catalog own (expect Veg Puff 18)'
select name, price from my_catalog('10000000-0000-0000-0000-00000000000a');
\echo 'catalog of B (expect 0)'
select count(*) from my_catalog('10000000-0000-0000-0000-00000000000b');
\echo 'place order for tomorow+2'
insert into orders(id,customer_id,delivery_date) values ('30000000-0000-0000-0000-00000000000a','10000000-0000-0000-0000-00000000000a', ist_today()+2);
\echo 'add item with fake price 1 (expect unit_price 18 enforced)'
insert into order_items(order_id,product_id,quantity,unit_price) values ('30000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000001',10,1);
select quantity, unit_price, line_total from order_items;
select subtotal, tax_total, total from orders;
\echo 'add unassigned product (expect ERROR not assigned)'
insert into order_items(order_id,product_id,quantity) values ('30000000-0000-0000-0000-00000000000a','20000000-0000-0000-0000-000000000002',5);
\echo 'order for customer B (expect ERROR/RLS)'
insert into orders(customer_id,delivery_date) values ('10000000-0000-0000-0000-00000000000b', ist_today()+2);
\echo 'order past cutoff (today) (expect ERROR cutoff)'
insert into orders(customer_id,delivery_date) values ('10000000-0000-0000-0000-00000000000a', ist_today()-1);
\echo 'customer tries to confirm (expect ERROR)'
update orders set status='confirmed' where id='30000000-0000-0000-0000-00000000000a';
\echo 'customer tries to tamper total (expect ERROR)'
update orders set total=1 where id='30000000-0000-0000-0000-00000000000a';
\echo 'customer edits qty (ok, total 15*18*1.05=283.50)'
update order_items set quantity=15;
select total from orders;
\echo 'customer tries to escalate role (expect ERROR)'
update profiles set role='super_admin' where id=auth.uid();
\echo 'audit logs (expect 0)'
select count(*) from audit_logs;
reset role;

\echo '=== CUSTOMER B ==='
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c2',false);
\echo 'orders visible (expect 0)'
select count(*) from orders;
\echo 'customer_products visible (expect 2, own only)'
select count(*) from customer_products;
reset role;

\echo '=== PRODUCTION ==='
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000b1',false);
\echo 'requirements (expect Veg Puff 15)'
select product_name, required_qty from production_requirements(ist_today()+2);
\echo 'change qty (expect ERROR)'
update order_items set quantity=99;
select quantity from order_items;
\echo 'production cannot see customer prices table (expect 0)'
select count(*) from customer_products;
\echo 'move pending->ready (expect ERROR, not confirmed yet)'
select status from set_order_status('30000000-0000-0000-0000-00000000000a','ready');
\echo 'update production progress (ok)'
select status from update_production(ist_today()+2,'20000000-0000-0000-0000-000000000001',15,'completed');
reset role;

\echo '=== ADMIN ==='
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-00000000000a',false);
select lock_orders_for_date(ist_today()+2) as locked;
select count(*) > 0 as audit_visible from audit_logs;
reset role;

\echo '=== CUSTOMER A after lock ==='
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000c1',false);
\echo 'edit locked order item (expect 0 rows / ERROR)'
update order_items set quantity=1;
select quantity from order_items;
reset role;

\echo '=== DISPATCH ==='
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000d1',false);
\echo 'pack (ok)'
select status from set_order_status('30000000-0000-0000-0000-00000000000a','packed','All good');
\echo 'record packed qty (ok, expect 15)'
select packed_qty from record_item_dispatch((select id from order_items limit 1), 15);
\echo 'dispatch (ok, dispatch_date set)'
select status, dispatch_date is not null as has_date from set_order_status('30000000-0000-0000-0000-00000000000a','dispatched','Van 2');
\echo 'try change qty (expect ERROR)'
update order_items set quantity=1;
reset role;

\echo '=== FINANCE ==='
set role authenticated; select set_config('request.jwt.claim.sub','00000000-0000-0000-0000-0000000000f1',false);
\echo 'sees orders value (expect 283.50)'
select total from orders;
\echo 'try change price (expect 0 rows updated)'
update customer_products set price=1;
\echo 'try change status (expect ERROR)'
select status from set_order_status('30000000-0000-0000-0000-00000000000a','delivered');
reset role;
