(() => {
  const ORDERS_KEY = 'freshmart-orders';
  const OVERRIDES_KEY = 'freshmart-order-status-overrides';
  const PRODUCTS_KEY = 'freshmart-admin-products';
  const $ = selector => document.querySelector(selector);
  const cloudConfig = window.FRESHMART_SUPABASE_CONFIG || {};
  const cloudConfigured = Boolean(cloudConfig.url && cloudConfig.publishableKey);
  const supabaseClient = window.freshmartSupabaseClient || null;
  let remoteOrders = null;
  const money = value => new Intl.NumberFormat('en-IN', { style: 'currency', currency: 'INR', maximumFractionDigits: 2 }).format(Number(value) || 0);
  const samples = [
    { number:'FM-DEMO-001', createdAt:new Date(Date.now()-5*60*1000).toISOString(), date:new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric'}).format(new Date(Date.now()-5*60*1000)), status:'Pending', customerName:'Preview customer', customerPhone:'Mobile number not added', items:'Fuji Apples (4 pack) × 1, Baby Spinach 250g × 1', total:612.5, deliverySlot:'Today · 4–6 PM', deliveryAddress:'New York 10001', sample:true },
    { number:'FM-240518', createdAt:new Date(Date.now()-52*60*1000).toISOString(), date:new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric'}).format(new Date(Date.now()-52*60*1000)), status:'Confirmed', customerName:'Preview customer', customerPhone:'Mobile number not added', items:'Avocados, bananas, milk and more', total:1128, deliverySlot:'Today · 2–4 PM', deliveryAddress:'New York 10001', sample:true },
    { number:'FM-240502', createdAt:new Date(Date.now()-26*60*60*1000).toISOString(), date:new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric'}).format(new Date(Date.now()-26*60*60*1000)), status:'Completed', customerName:'Preview customer', customerPhone:'Mobile number not added', items:'Strawberries, sourdough, eggs and tea', total:986, deliverySlot:'Previous order', deliveryAddress:'New York 10001', sample:true },
    { number:'FM-240421', createdAt:new Date(Date.now()-5*24*60*60*1000).toISOString(), date:new Intl.DateTimeFormat('en-IN',{day:'numeric',month:'short',year:'numeric'}).format(new Date(Date.now()-5*24*60*60*1000)), status:'Delivered', customerName:'Preview customer', customerPhone:'Mobile number not added', items:'Spinach, orange juice and granola', total:754, deliverySlot:'Previous order', deliveryAddress:'New York 10001', sample:true }
  ];
  const statuses = ['Pending','Confirmed','Processing','Packed','Out for delivery','Delivered','Completed','Cancelled'];
  const seedProducts = [
    {id:'p-1',name:'Organic Bananas',category:'Fruits & Vegetables',price:141.25,stock:32,image:'https://images.unsplash.com/photo-1571771894821-ce9b6c11b08e?w=120&h=120&fit=crop',active:true},
    {id:'p-2',name:'Fresh Strawberries',category:'Fruits & Vegetables',price:378.25,stock:8,image:'https://images.unsplash.com/photo-1464965911861-746a04b4bca6?w=120&h=120&fit=crop',active:true},
    {id:'p-3',name:'Whole Milk 1L',category:'Dairy',price:236.05,stock:4,image:'https://images.unsplash.com/photo-1563636619-e9143da7973b?w=120&h=120&fit=crop',active:true},
    {id:'p-4',name:'Sourdough Bread',category:'Bakery',price:425.65,stock:16,image:'https://images.unsplash.com/photo-1509440159596-0249088772ff?w=120&h=120&fit=crop',active:true},
    {id:'p-5',name:'Potato Chips Variety',category:'Snacks',price:473.05,stock:0,image:'https://images.unsplash.com/photo-1566478989037-eec170784d0b?w=120&h=120&fit=crop',active:true}
  ];
  const inventoryDefaults = Object.fromEntries(seedProducts.map(product => [product.id, product.stock]));
  const safeRead = (key, fallback) => { try { const value = JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback)); return value ?? fallback; } catch { return fallback; } };
  const getProducts = () => safeRead(PRODUCTS_KEY, seedProducts);
  const getStock = product => {
    const stock = safeRead('freshmart-admin-inventory', inventoryDefaults);
    return Number(stock[product.id] ?? product.stock ?? 0);
  };
  const normalize = status => String(status || 'Pending').toLowerCase().replaceAll(' ','-');
  const isActiveOrder = order => !['delivered','completed','cancelled'].includes(String(order.status || '').trim().toLowerCase());
  function getOrderTimestamp(order) {
    const exact = Date.parse(order.createdAt || '');
    if (Number.isFinite(exact)) return { timestamp: exact, approximate: false };
    const day = Date.parse(`${order.date || ''} 00:00:00`);
    return Number.isFinite(day) ? { timestamp: day, approximate: true } : { timestamp: null, approximate: false };
  }
  function getOrderDay(order) {
    const timestamp = getOrderTimestamp(order).timestamp;
    if (timestamp === null) return { key: 'unknown', label: 'Date unavailable' };
    const orderDate = new Date(timestamp);
    const dayNumber = Date.UTC(orderDate.getFullYear(), orderDate.getMonth(), orderDate.getDate());
    const today = new Date();
    const todayNumber = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
    const daysAgo = Math.round((todayNumber - dayNumber) / 86400000);
    const label = daysAgo === 0 ? 'Today' : daysAgo === 1 ? 'Yesterday' : orderDate.toLocaleDateString('en-IN', { day: 'numeric', month: 'long', year: 'numeric' });
    const key = `${orderDate.getFullYear()}-${String(orderDate.getMonth() + 1).padStart(2, '0')}-${String(orderDate.getDate()).padStart(2, '0')}`;
    return { key, label };
  }
  function elapsedLabel(timestamp, approximate) {
    const totalSeconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    const days = Math.floor(totalSeconds / 86400);
    const hours = Math.floor((totalSeconds % 86400) / 3600);
    const minutes = Math.floor((totalSeconds % 3600) / 60);
    const seconds = totalSeconds % 60;
    const duration = days ? `${days}d ${hours}h` : hours ? `${hours}h ${String(minutes).padStart(2,'0')}m` : minutes ? `${minutes} min ${String(seconds).padStart(2,'0')} sec` : `${seconds} sec`;
    return `${approximate ? '~' : ''}${duration}`;
  }
  function updateElapsedTimers() {
    document.querySelectorAll('[data-order-elapsed]').forEach(cell => {
      const timestamp = Number(cell.dataset.timestamp);
      if (!Number.isFinite(timestamp)) return;
      cell.textContent = elapsedLabel(timestamp, cell.dataset.approximate === 'true');
    });
  }
  const relativeOrderTime = order => {
    const timestamp = Date.parse(order.createdAt || '');
    if (!Number.isFinite(timestamp)) return order.date || 'Time unavailable';
    const seconds = Math.max(0, Math.floor((Date.now() - timestamp) / 1000));
    if (seconds < 45) return 'Just now';
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
    const days = Math.floor(hours / 24);
    if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
    const months = Math.floor(days / 30);
    if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
    const years = Math.floor(months / 12);
    return `${years} year${years === 1 ? '' : 's'} ago`;
  };
  const getOrders = () => {
    if (remoteOrders !== null) return remoteOrders;
    const saved = safeRead(ORDERS_KEY, []);
    const overrides = safeRead(OVERRIDES_KEY, {});
    const realOrders = Array.isArray(saved) ? saved.map(order => ({...order, sample:false})) : [];
    const demoOrders = samples.map(order => ({...order, status:overrides[order.number]?.status || overrides[order.number] || order.status, sample:true}));
    return [...realOrders, ...demoOrders].sort((a, b) => {
      const timeA = getOrderTimestamp(a).timestamp ?? 0;
      const timeB = getOrderTimestamp(b).timestamp ?? 0;
      return timeB - timeA;
    });
  };
  const statusMarkup = status => `<span class="status-badge status-${normalize(status)}">${escapeHtml(status || 'Pending')}</span>`;
  const escapeHtml = value => String(value ?? '').replace(/[&<>"']/g, char => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[char]));
  async function saveStatus(order, status) {
    if (order.remote && supabaseClient) {
      const { error } = await supabaseClient.from('orders').update({ status }).eq('id', order.id);
      if (error) { window.alert(`Could not update order: ${error.message}`); return; }
      await refreshRemoteOrders();
      return;
    }
    if (order.sample) {
      const overrides = safeRead(OVERRIDES_KEY, {});
      overrides[order.number] = {...(typeof overrides[order.number] === 'object' ? overrides[order.number] : {}), status};
      localStorage.setItem(OVERRIDES_KEY, JSON.stringify(overrides));
    } else {
      const list = safeRead(ORDERS_KEY, []);
      const index = list.findIndex(item => item.number === order.number);
      if (index < 0) return;
      list[index] = {...list[index], status};
      localStorage.setItem(ORDERS_KEY, JSON.stringify(list));
    }
    render();
  }
  function openDetails(order) {
    const steps = ['Pending', 'Confirmed', 'Processing', 'Packed', 'Out for delivery', 'Delivered', 'Completed'];
    const current = normalize(order.status);
    const currentIndex = steps.findIndex(step => normalize(step) === current);
    const timeline = current === 'cancelled'
      ? `<div class="order-timeline"><h3>Order timeline</h3><p class="timeline-cancelled">Order cancelled</p></div>`
      : `<div class="order-timeline"><h3>Order timeline</h3><ol>${steps.map((step, index) => `<li class="${index <= currentIndex ? 'is-reached' : ''} ${index === currentIndex ? 'is-current' : ''}"><span class="timeline-dot"></span><span>${escapeHtml(step)}</span>${index === currentIndex ? '<b>Current</b>' : ''}${index > currentIndex ? `<button type="button" data-timeline-status="${escapeHtml(step)}">Set status</button>` : ''}</li>`).join('')}</ol></div>`;
    $('#order-details').innerHTML = `<p class="eyebrow">ORDER DETAILS</p><h2 class="detail-title">${escapeHtml(order.number)}</h2>${statusMarkup(order.status)}<div class="detail-grid"><div class="detail-item"><small>Customer</small><strong>${escapeHtml(order.customerName || 'Customer')}</strong></div><div class="detail-item"><small>Mobile</small><strong>${escapeHtml(order.customerPhone || 'Not provided')}</strong></div><div class="detail-item"><small>Delivery window</small><strong>${escapeHtml(order.deliverySlot || 'Not scheduled')}</strong></div><div class="detail-item"><small>Order total</small><strong>${money(order.total)}</strong></div><div class="detail-item" style="grid-column:1/-1"><small>Delivery address</small><strong>${escapeHtml(order.deliveryAddress || 'Not provided')}</strong></div></div><p class="detail-products"><b>Items</b><br>${escapeHtml(order.items || 'Items unavailable')}</p>${timeline}`;
    $('#order-details').querySelectorAll('[data-timeline-status]').forEach(button => button.addEventListener('click', async () => {
      button.disabled = true;
      await saveStatus(order, button.dataset.timelineStatus);
      $('#order-dialog').close();
    }));
    $('#order-dialog').showModal();
  }
  function buildBarChart(container, orders, days) {
    const today = new Date(); today.setHours(0,0,0,0);
    const dates = Array.from({length:days}, (_,index) => { const date = new Date(today); date.setDate(today.getDate()-(days-1-index)); return date; });
    const totals = dates.map(date => orders.filter(order => {
      const ts = getOrderTimestamp(order).timestamp;
      if (ts === null || ['cancelled'].includes(String(order.status).toLowerCase())) return false;
      const placed = new Date(ts); return placed.getFullYear()===date.getFullYear() && placed.getMonth()===date.getMonth() && placed.getDate()===date.getDate();
    }).reduce((sum,order)=>sum+(Number(order.total)||0),0));
    const max = Math.max(...totals, 1);
    container.innerHTML = dates.map((date,index) => `<div class="chart-day"><div class="chart-value">${money(totals[index])}</div><div class="chart-track"><span style="height:${Math.max(totals[index] ? 6 : 2, totals[index]/max*100)}%"></span></div><small>${date.toLocaleDateString('en-IN',{day:'numeric',month:'short'})}</small></div>`).join('');
  }
  function renderDashboard(orders) {
    const days = Number($('#dashboard-range').value) || 7;
    buildBarChart($('#sales-chart'), orders, days);
    const recent = orders.slice().sort((a,b)=>(getOrderTimestamp(b).timestamp??0)-(getOrderTimestamp(a).timestamp??0)).slice(0,5);
    $('#dashboard-recent-orders').innerHTML = recent.length ? recent.map(order=>`<div class="recent-order"><span><strong>${escapeHtml(order.number)}</strong><small>${escapeHtml(order.customerName||'Customer')} · ${escapeHtml(relativeOrderTime(order))}</small></span><span>${statusMarkup(order.status)}<b>${money(order.total)}</b></span></div>`).join('') : '<p class="section-note">No orders yet.</p>';
  }
  function renderProducts() {
    const query = $('#product-search').value.trim().toLowerCase();
    const products = getProducts().filter(product => `${product.name} ${product.category}`.toLowerCase().includes(query));
    $('#products-body').innerHTML = products.map(product=>`<tr><td><span class="product-cell">${product.image?`<img src="${escapeHtml(product.image)}" alt=""/>`:''}<strong>${escapeHtml(product.name)}</strong></span></td><td>${escapeHtml(product.category)}</td><td class="total-cell">${money(product.price)}</td><td>${getStock(product)}</td><td><span class="status-badge ${product.active===false?'status-cancelled':'status-delivered'}">${product.active===false?'Hidden':'Active'}</span></td><td><button class="details-button" data-edit-product="${escapeHtml(product.id)}">Edit</button><button class="details-button" data-toggle-product="${escapeHtml(product.id)}">${product.active===false?'Show':'Hide'}</button></td></tr>`).join('');
    $('#products-body').querySelectorAll('[data-edit-product]').forEach(button=>button.addEventListener('click',()=>openProductEditor(products.find(item=>item.id===button.dataset.editProduct))));
    $('#products-body').querySelectorAll('[data-toggle-product]').forEach(button=>button.addEventListener('click',()=>{const all=getProducts();const item=all.find(product=>product.id===button.dataset.toggleProduct);if(item){item.active=item.active===false;localStorage.setItem(PRODUCTS_KEY,JSON.stringify(all));renderProducts();}}));
  }
  function openProductEditor(product) {
    $('#product-form').reset();
    $('#product-id').value=product?.id||'';
    $('#product-name').value=product?.name||'';
    $('#product-category').value=product?.category||'';
    $('#product-price').value=product?.price??'';
    $('#product-stock').value=product?getStock(product):0;
    $('#product-image').value=product?.image||'';
    $('#product-dialog-title').textContent=product?'Edit product':'Add product';
    $('#delete-product-button').hidden=!product;
    $('#product-dialog').showModal();
  }
  function renderCustomers(orders) {
    const customers=new Map();
    orders.forEach(order=>{
      const phone=String(order.customerPhone||'').trim(); const name=String(order.customerName||'Customer').trim(); const key=order.customerId||phone||name.toLowerCase();
      const entry=customers.get(key)||{name,phone,count:0,spent:0,last:0}; entry.count++; if(String(order.status).toLowerCase()!=='cancelled')entry.spent+=Number(order.total)||0; entry.last=Math.max(entry.last,getOrderTimestamp(order).timestamp||0); customers.set(key,entry);
    });
    const profile=safeRead('freshmart-account-profile',null);
    if(profile&&(profile.name||profile.phone)){
      const match=[...customers.entries()].find(([,customer])=>(profile.phone&&customer.phone===profile.phone)||(profile.name&&customer.name.toLowerCase()===String(profile.name).toLowerCase()));
      if(match){match[1].name=profile.name||match[1].name;match[1].phone=profile.phone||match[1].phone;}
      else customers.set(profile.id||profile.phone||String(profile.name).toLowerCase(),{name:profile.name||'FreshMart customer',phone:profile.phone||'',count:0,spent:0,last:0});
    }
    const query=$('#customer-search').value.trim().toLowerCase(); const list=[...customers.values()].filter(customer=>`${customer.name} ${customer.phone}`.toLowerCase().includes(query)).sort((a,b)=>b.last-a.last);
    $('#customer-count').textContent=`${customers.size} customer${customers.size===1?'':'s'}`;
    $('#customers-empty').hidden=list.length>0;
    $('#customers-body').innerHTML=list.map(customer=>`<tr><td class="customer-name">${escapeHtml(customer.name)}</td><td>${escapeHtml(customer.phone||'—')}</td><td>${customer.count}</td><td class="total-cell">${money(customer.spent)}</td><td>${customer.last?new Date(customer.last).toLocaleDateString('en-IN',{day:'numeric',month:'short',year:'numeric'}):'—'}</td></tr>`).join('');
  }
  function renderInventory() {
    const products=getProducts(); const query=$('#inventory-search').value.trim().toLowerCase(); const list=products.filter(product=>`${product.name} ${product.category}`.toLowerCase().includes(query));
    const low=products.filter(product=>getStock(product)<=5).length; $('#low-stock-count').textContent=`${low} low stock`;
    $('#inventory-body').innerHTML=list.map(product=>{const stock=getStock(product);return `<tr><td class="customer-name">${escapeHtml(product.name)}</td><td>${escapeHtml(product.category)}</td><td><strong>${stock}</strong></td><td><span class="status-badge ${stock===0?'status-cancelled':stock<=5?'status-pending':'status-delivered'}">${stock===0?'Out of stock':stock<=5?'Low stock':'In stock'}</span></td><td><input class="stock-input" type="number" min="0" step="1" value="${stock}" data-stock-product="${escapeHtml(product.id)}" aria-label="Available stock for ${escapeHtml(product.name)}"/></td></tr>`;}).join('');
    $('#inventory-body').querySelectorAll('[data-stock-product]').forEach(input=>input.addEventListener('change',()=>{const stock=safeRead('freshmart-admin-inventory',inventoryDefaults);stock[input.dataset.stockProduct]=Math.max(0,Number(input.value)||0);localStorage.setItem('freshmart-admin-inventory',JSON.stringify(stock));renderInventory();}));
  }
  function renderReports(orders) {
    const range=$('#reports-range').value; const cutoff=range==='all'?0:Date.now()-Number(range)*86400000;
    const rows=orders.filter(order=>(getOrderTimestamp(order).timestamp??0)>=cutoff); const sales=rows.filter(order=>String(order.status).toLowerCase()!=='cancelled');
    const revenue=sales.reduce((sum,order)=>sum+(Number(order.total)||0),0);
    $('#report-revenue').textContent=money(revenue);$('#report-orders').textContent=rows.length;$('#report-average').textContent=money(sales.length?revenue/sales.length:0);$('#report-completed').textContent=sales.filter(order=>['delivered','completed'].includes(String(order.status).toLowerCase())).length;
    if(range==='all') buildBarChart($('#reports-chart'),rows,30); else buildBarChart($('#reports-chart'),rows,Number(range));
    $('#reports-note').textContent=`Report includes ${rows.length} order${rows.length===1?'':'s'} in the selected period. Cancelled orders are excluded from sales revenue.`;
  }
  const pageTitles={dashboard:'Dashboard',products:'Manage Products',orders:'Manage Orders',customers:'Manage Customers',inventory:'Inventory',reports:'Reports'};
  function showPage(page) {
    if(!pageTitles[page]) page='dashboard';
    document.querySelectorAll('.admin-page').forEach(section=>section.classList.toggle('active-page',section.id===`${page}-page`));
    document.querySelectorAll('.nav-item[data-page]').forEach(link=>link.classList.toggle('active',link.dataset.page===page));
    $('#page-title').textContent=pageTitles[page];
    if(page==='products')renderProducts();if(page==='customers')renderCustomers(getOrders());if(page==='inventory')renderInventory();if(page==='reports')renderReports(getOrders());
    if(page==='dashboard')renderDashboard(getOrders());
  }
  function render() {
    const orders = getOrders();
    const query = $('#order-search').value.trim().toLowerCase();
    const selectedDay = $('#day-search').value;
    const filter = $('#status-filter').value.toLowerCase();
    const filtered = orders.filter(order => {
      const text = [order.number,order.customerName,order.customerPhone,order.items].join(' ').toLowerCase();
      return (!query || text.includes(query)) && (!selectedDay || getOrderDay(order).key === selectedDay) && (filter === 'all' || String(order.status || 'Pending').toLowerCase() === filter);
    });
    filtered.sort((a, b) => (getOrderTimestamp(b).timestamp ?? 0) - (getOrderTimestamp(a).timestamp ?? 0));
    const pending = orders.filter(o => ['pending','confirmed'].includes(String(o.status).toLowerCase())).length;
    const progress = orders.filter(o => ['processing','packed','out for delivery'].includes(String(o.status).toLowerCase())).length;
    const revenue = orders.filter(o => !['cancelled'].includes(String(o.status).toLowerCase())).reduce((sum,o)=>sum+(Number(o.total)||0),0);
    $('#stat-total').textContent = orders.length;
    $('#stat-pending').textContent = pending;
    $('#stat-progress').textContent = progress;
    $('#stat-revenue').textContent = money(revenue);
    $('#nav-order-count').textContent = orders.length;
    $('#result-count').textContent = `Showing ${filtered.length} of ${orders.length} orders`;
    $('#last-updated').textContent = new Intl.DateTimeFormat('en-IN',{hour:'numeric',minute:'2-digit',second:'2-digit'}).format(new Date());
    $('#empty-state').hidden = filtered.length > 0;
    $('#empty-description').textContent = selectedDay ? `No orders were placed on ${new Date(`${selectedDay}T00:00:00`).toLocaleDateString('en-IN', { day:'numeric', month:'long', year:'numeric' })}.` : 'Orders placed in the customer preview will appear here.';
    let previousDay = '';
    $('#orders-body').innerHTML = filtered.map(order => {
      const day = getOrderDay(order);
      const dayHeading = day.key !== previousDay
        ? `<tr class="day-group-row"><td colspan="7">${escapeHtml(day.label)}</td></tr>`
        : '';
      previousDay = day.key;
      const time = getOrderTimestamp(order);
      const when = isActiveOrder(order) && time.timestamp !== null
        ? `<span data-order-elapsed data-timestamp="${time.timestamp}" data-approximate="${time.approximate}" title="${time.approximate ? 'Approximate: this older order has no exact time saved.' : 'Time elapsed since the customer placed this order.'}"></span>`
        : `<span class="date-cell">${escapeHtml(order.date || 'Time unavailable')}</span>`;
      return `${dayHeading}<tr><td><span class="order-id">${escapeHtml(order.number)}</span></td><td><span class="customer-name">${escapeHtml(order.customerName || 'Customer')}</span><span class="customer-phone">${escapeHtml(order.customerPhone || '—')}</span></td><td class="date-cell">${when}</td><td class="total-cell">${money(order.total)}</td><td>${statusMarkup(order.status)}</td><td><select class="status-select" data-status-order="${escapeHtml(order.number)}" aria-label="Change status for ${escapeHtml(order.number)}">${statuses.map(s=>`<option ${String(order.status).toLowerCase()===s.toLowerCase()?'selected':''}>${s}</option>`).join('')}</select></td><td><button class="details-button" data-detail-order="${escapeHtml(order.number)}">Details</button></td></tr>`;
    }).join('');
    updateElapsedTimers();
    $('#orders-body').querySelectorAll('[data-status-order]').forEach(select => select.addEventListener('change', () => { const order=orders.find(o=>o.number===select.dataset.statusOrder); if(order) void saveStatus(order,select.value); }));
    $('#orders-body').querySelectorAll('[data-detail-order]').forEach(button => button.addEventListener('click', () => { const order=orders.find(o=>o.number===button.dataset.detailOrder); if(order) openDetails(order); }));
    renderDashboard(orders);
    if($('#customers-page').classList.contains('active-page')) renderCustomers(orders);
    if($('#reports-page').classList.contains('active-page')) renderReports(orders);
  }
  document.querySelectorAll('.nav-item[data-page]').forEach(link=>link.addEventListener('click',event=>{event.preventDefault();showPage(link.dataset.page);}));
  document.querySelectorAll('[data-go-page]').forEach(button=>button.addEventListener('click',()=>showPage(button.dataset.goPage)));
  $('#order-search').addEventListener('input', render);
  $('#day-search').addEventListener('change', render);
  $('#clear-day-search').addEventListener('click', () => { $('#day-search').value = ''; render(); });
  $('#status-filter').addEventListener('change', render);
  $('#refresh-button').addEventListener('click', render);
  $('#dashboard-range').addEventListener('change',()=>renderDashboard(getOrders()));
  $('#reports-range').addEventListener('change',()=>renderReports(getOrders()));
  $('#product-search').addEventListener('input',renderProducts);
  $('#customer-search').addEventListener('input',()=>renderCustomers(getOrders()));
  $('#inventory-search').addEventListener('input',renderInventory);
  $('#add-product-button').addEventListener('click',()=>openProductEditor(null));
  $('#product-dialog-close').addEventListener('click',()=>$('#product-dialog').close());
  $('#product-form').addEventListener('submit',event=>{
    event.preventDefault();
    const all=getProducts();const id=$('#product-id').value||`p-${Date.now()}`;
    const product={id,name:$('#product-name').value.trim(),category:$('#product-category').value.trim(),price:Number($('#product-price').value),stock:Math.max(0,Number($('#product-stock').value)||0),image:$('#product-image').value.trim(),active:all.find(item=>item.id===id)?.active!==false};
    const index=all.findIndex(item=>item.id===id);if(index<0)all.unshift(product);else all[index]=product;
    localStorage.setItem(PRODUCTS_KEY,JSON.stringify(all));const stock=safeRead('freshmart-admin-inventory',inventoryDefaults);stock[id]=product.stock;localStorage.setItem('freshmart-admin-inventory',JSON.stringify(stock));
    $('#product-dialog').close();renderProducts();renderInventory();
  });
  $('#delete-product-button').addEventListener('click',()=>{
    const id=$('#product-id').value;if(!id||!window.confirm('Delete this product from the admin preview?'))return;
    localStorage.setItem(PRODUCTS_KEY,JSON.stringify(getProducts().filter(item=>item.id!==id)));
    const stock=safeRead('freshmart-admin-inventory',inventoryDefaults);delete stock[id];localStorage.setItem('freshmart-admin-inventory',JSON.stringify(stock));
    $('#product-dialog').close();renderProducts();renderInventory();
  });
  window.addEventListener('storage',event=>{if(!event.key||[PRODUCTS_KEY,'freshmart-admin-inventory'].includes(event.key)){renderProducts();renderInventory();}});
  window.addEventListener('storage', event => { if (!event.key || [ORDERS_KEY,OVERRIDES_KEY].includes(event.key)) render(); if(!event.key||event.key==='freshmart-account-profile'){if($('#customers-page').classList.contains('active-page'))renderCustomers(getOrders());} });

  function mapRemoteOrder(row) {
    const itemList = Array.isArray(row.items) ? row.items : [];
    const created = new Date(row.created_at);
    return {
      id: row.id,
      number: row.number || row.order_number,
      createdAt: row.created_at,
      date: Number.isNaN(created.getTime()) ? 'Date unavailable' : created.toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }),
      status: row.status,
      customerName: row.customer_name,
      customerPhone: row.customer_phone,
      items: itemList.map(item => `${item.name || 'Item'} × ${item.qty || 1}`).join(', '),
      cartItems: itemList,
      total: row.total,
      deliverySlot: row.delivery_slot,
      deliveryAddress: row.delivery_address,
      remote: true
    };
  }

  async function refreshRemoteOrders() {
    if (!supabaseClient) return;
    const { data, error } = await supabaseClient.from('orders').select('*').order('created_at', { ascending: false });
    if (error) {
      $('#admin-auth-message').textContent = `Could not load orders: ${error.message}`;
      return;
    }
    remoteOrders = (data || []).map(mapRemoteOrder);
    render();
  }

  async function verifyAdminSession() {
    const { data: { user } } = await supabaseClient.auth.getUser();
    if (!user) return false;
    const { data: profile, error } = await supabaseClient.from('profiles').select('role').eq('id', user.id).maybeSingle();
    if (error || profile?.role !== 'admin') {
      await supabaseClient.auth.signOut();
      $('#admin-auth-message').textContent = 'This account does not have FreshMart admin access.';
      return false;
    }
    return true;
  }

  async function unlockAdmin() {
    if (!await verifyAdminSession()) return;
    document.body.classList.remove('admin-locked');
    $('#admin-auth-screen').hidden = true;
    $('#admin-user-label').textContent = 'Authorized admin';
    $('#admin-source-label').textContent = 'Supabase live orders';
    $('#admin-mode-pill').innerHTML = '<i></i> Live Supabase';
    $('#admin-sign-out').hidden = false;
    $('#notice-title').textContent = 'Live Supabase orders';
    $('#notice-copy').textContent = ' · Orders are shared across customer devices and refresh live. Product and inventory editing is in browser preview mode until those tables are connected.';
    await refreshRemoteOrders();
    supabaseClient.channel('freshmart-admin-orders')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'orders' }, () => { void refreshRemoteOrders(); })
      .subscribe();
  }

  if (supabaseClient) {
    $('#admin-sign-out').addEventListener('click', async () => {
      await supabaseClient.auth.signOut();
      window.location.reload();
    });
    $('#admin-auth-form').addEventListener('submit', async event => {
      event.preventDefault();
      $('#admin-login-button').disabled = true;
      $('#admin-auth-message').textContent = 'Signing in…';
      const { error } = await supabaseClient.auth.signInWithPassword({ email: $('#admin-email').value.trim(), password: $('#admin-password').value });
      $('#admin-login-button').disabled = false;
      if (error) { $('#admin-auth-message').textContent = error.message; return; }
      await unlockAdmin();
    });
    supabaseClient.auth.getSession().then(async ({ data }) => {
      if (data.session) await unlockAdmin();
    });
    window.setInterval(() => { if (!document.body.classList.contains('admin-locked')) void refreshRemoteOrders(); }, 15000);
  } else if (!cloudConfigured) {
    document.body.classList.remove('admin-locked');
  } else {
    $('#admin-auth-message').textContent = 'Supabase could not start. Admin access remains locked.';
  }

  render();
  showPage(location.hash.replace('#','') || 'dashboard');
  window.setInterval(render, 5000);
  window.setInterval(updateElapsedTimers, 1000);
})();
