import { useState, useEffect, useRef } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { BarcodeScanner } from './Scanner'
import './App.css'

function App() {
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

  // --- STATE ---
  const [products, setProducts] = useState([])
  const [history, setHistory] = useState([])
  const [transactions, setTransactions] = useState([])
  const [cart, setCart] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [showScanner, setShowScanner] = useState(false)
  
  // STATE PENCARIAN & FILTER
  const [searchTerm, setSearchTerm] = useState('')
  const [stockFilter, setStockFilter] = useState('all') 

  const [summary, setSummary] = useState({ today_revenue: 0, today_profit: 0, today_transactions: 0, critical_stock: 0 })

  // AUTH STATE
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [showLoginModal, setShowLoginModal] = useState(false) 
  const [userRole, setUserRole] = useState('') 
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  // ADMIN STATE
  const [formMode, setFormMode] = useState('add') 
  const [editId, setEditId] = useState(null)      
  const [formData, setFormData] = useState({ sku: '', name: '', price: '', stock: '', description: '', capital_price: '', hex_code: '#e2e8f0' })
  const [imageFile, setImageFile] = useState(null)
  const [filterStartDate, setFilterStartDate] = useState('')
  const [filterEndDate, setFilterEndDate] = useState('')
  const formRef = useRef(null)

  // --- EFFECT ---
  useEffect(() => {
    const savedRole = localStorage.getItem('user_role')
    const savedName = localStorage.getItem('user_name') 
    if (savedRole) {
      setIsLoggedIn(true); setUserRole(savedRole); setUsername(savedName || 'Staff')
      if (savedRole === 'admin') { refreshAdminData() }
    }
    fetchProducts()
  }, [])

  useEffect(() => { if (userRole === 'admin') fetchHistory() }, [filterStartDate, filterEndDate])

  const refreshAdminData = () => {
      fetchHistory(); fetchSummary(); fetchTransactions();
  }

  const fetchProducts = () => { setIsLoading(true); fetch(`${API_URL}/products`).then(r=>r.json()).then(d=>setProducts(d||[])).finally(()=>setIsLoading(false)) }
  const fetchHistory = () => { let url = `${API_URL}/history`; if (filterStartDate && filterEndDate) { url += `?start=${filterStartDate}&end=${filterEndDate}` }; fetch(url).then(r=>r.json()).then(d=>setHistory(d||[])) }
  const fetchSummary = () => { fetch(`${API_URL}/summary`).then(r=>r.json()).then(d => setSummary(d || {today_revenue:0, today_profit:0, today_transactions:0, critical_stock:0})) }
  const fetchTransactions = () => { fetch(`${API_URL}/transactions`).then(r=>r.json()).then(d => setTransactions(d || [])) }

  // --- LOGIKA FILTER PENCARIAN ---
  const filteredProducts = products.filter(p => {
      const matchText = p.name.toLowerCase().includes(searchTerm.toLowerCase()) || p.sku.toLowerCase().includes(searchTerm.toLowerCase());
      let matchStock = true;
      if (stockFilter === 'low') matchStock = p.stock < 5;
      if (stockFilter === 'available') matchStock = p.stock > 0;
      return matchText && matchStock;
  })

  // --- FEATURES ---
  const handleDownloadExcel = () => {
      let url = `${API_URL}/report/excel`
      if (filterStartDate && filterEndDate) { url += `?start=${filterStartDate}&end=${filterEndDate}` }
      window.open(url, '_blank')
  }

  // 🔥 UPDATE: FUNGSI CETAK STRUK THERMAL (58mm) 🔥
  const handlePrintInvoice = (cartData, totalPayment) => {
    // 1. Setup Kertas 58mm (Panjang kita set dinamis/panjang 200mm buat gulungan)
    const doc = new jsPDF({
        orientation: 'portrait',
        unit: 'mm',
        format: [58, 200] 
    })

    const cashierName = isLoggedIn ? username : "Self-Service"

    // 2. Header Toko
    doc.setFontSize(10); doc.setFont("helvetica", "bold");
    doc.text("TITANIUM PAINTS", 29, 10, { align: "center" }) // 29 adalah titik tengah dari 58
    
    doc.setFontSize(7); doc.setFont("helvetica", "normal");
    doc.text("Jl. Teknologi No. 1, Cyber City", 29, 14, { align: "center" })
    doc.text("-------------------------------------------", 29, 17, { align: "center" })

    // 3. Info Transaksi
    doc.text(`Tgl : ${new Date().toLocaleDateString()}`, 2, 22)
    doc.text(`Jam : ${new Date().toLocaleTimeString()}`, 2, 25)
    doc.text(`Kasir: ${cashierName}`, 2, 28)

    // 4. Tabel Barang (Simple & Padat)
    const tableRows = cartData.map(item => [
        item.name.substring(0, 15), // Potong nama biar gak kepanjangan
        `x${item.quantity}`,
        (item.price * item.quantity).toLocaleString()
    ])

    autoTable(doc, {
      startY: 31,
      head: [['Item', 'Qty', 'Total']],
      body: tableRows,
      theme: 'plain', // Polos biar hemat tinta
      styles: { fontSize: 7, cellPadding: 1, overflow: 'ellipsize' },
      headStyles: { fillColor: [220, 220, 220], textColor: 0, fontStyle: 'bold' },
      columnStyles: {
          0: { cellWidth: 28 }, // Nama barang lebar
          1: { cellWidth: 8, halign: 'center' }, // Qty sempit
          2: { cellWidth: 16, halign: 'right' } // Harga rata kanan
      },
      margin: { left: 2, right: 2 } // Margin tipis
    })

    // 5. Total & Footer
    const finalY = doc.lastAutoTable.finalY + 5
    doc.setFontSize(9); doc.setFont("helvetica", "bold");
    doc.text(`TOTAL: Rp ${totalPayment.toLocaleString()}`, 56, finalY, { align: "right" })

    doc.setFontSize(7); doc.setFont("helvetica", "italic");
    doc.text("Terima Kasih!", 29, finalY + 8, { align: "center" })
    doc.text("Barang yg dibeli tidak dpt ditukar", 29, finalY + 11, { align: "center" })

    // 6. Simpan / Buka Print Preview
    doc.save(`Struk_Thermal_${Date.now()}.pdf`)
  }

  const handleCheckout = async () => {
    if (!cart.length) return alert("Keranjang kosong!")
    if (!confirm("Proses pesanan ini?")) return
    setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/order`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cart) })
      if (res.ok) { 
        const totalAmount = cart.reduce((a,c) => a + (c.price * c.quantity), 0)
        handlePrintInvoice(cart, totalAmount) // Panggil fungsi cetak baru
        alert("Pesanan Berhasil! Struk tercetak."); setCart([]); fetchProducts(); 
        if(userRole === 'admin') refreshAdminData();
      } else { alert("Gagal"); }
    } catch(e) { alert("Error Koneksi") } finally { setIsLoading(false) }
  }

  const handleScanResult = (skuResult) => {
    const foundProduct = products.find(p => p.sku === skuResult);
    if (foundProduct) { addToCart(foundProduct); alert(`Produk Ditemukan: ${foundProduct.name}`); setShowScanner(false); }
  }

  const handleLogin = async (e) => {
    e.preventDefault(); setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({username, password}) })
      if (res.ok) {
        const data = await res.json(); setIsLoggedIn(true); setUserRole(data.role); localStorage.setItem('user_role', data.role); localStorage.setItem('user_name', username);
        setShowLoginModal(false); if (data.role === 'admin') refreshAdminData();
      } else { alert("Salah Username/Password") }
    } catch(err) { alert("Error Server") } finally { setIsLoading(false) }
  }

  const handleLogout = () => { setIsLoggedIn(false); setUserRole(''); setUsername(''); setCart([]); localStorage.clear(); setHistory([]); setShowLoginModal(false); }
  
  const addToCart = (p) => { 
      const exist = cart.find(i => i.product_id === p.id); 
      if (exist) setCart(cart.map(i => i.product_id === p.id ? { ...i, quantity: i.quantity + 1 } : i)); 
      else setCart([...cart, { product_id: p.id, name: p.name, price: p.price, quantity: 1 }]) 
  }

  const handleSubmitProduct = async (e) => {
    e.preventDefault(); const payload = new FormData(); Object.keys(formData).forEach(k => payload.append(k, formData[k])); 
    if (imageFile) payload.append('image', imageFile); if (formMode === 'edit') payload.append('id', editId); 
    const url = formMode === 'edit' ? `${API_URL}/product/edit` : `${API_URL}/product/add`; 
    const res = await fetch(url, { method: 'POST', body: payload }); 
    if(res.ok){ alert("Disimpan!"); setFormMode('add'); setFormData({sku: '', name: '', price: '', stock: '', description: '', capital_price: '', hex_code: '#e2e8f0'}); fetchProducts(); refreshAdminData(); }
    else { alert("Gagal Simpan"); }
  }

  const handleDeleteClick = async (id) => { if(!confirm("Hapus?")) return; const res = await fetch(`${API_URL}/product/delete?id=${id}`, { method: 'POST' }); if(res.ok) { alert("Terhapus!"); fetchProducts(); refreshAdminData(); } else { alert("Gagal: Produk ada di history"); } }
  
  const chartData = history.reduce((acc, curr) => { const d = curr.date.substring(0, 10); const e = acc.find(i => i.name === d); if (e) { e.Omzet += curr.total_price; e.Profit += (curr.total_profit || 0) } else { acc.push({ name: d, Omzet: curr.total_price, Profit: (curr.total_profit || 0) }) }; return acc }, []).reverse()

  if (showLoginModal) { return ( <div className="container"><div className="login-box"><h1 className="brand">STAFF AREA</h1><input placeholder="Username" onChange={e=>setUsername(e.target.value)} style={{marginBottom:'1rem'}} /><input type="password" placeholder="Password" onChange={e=>setPassword(e.target.value)} style={{marginBottom:'1rem'}} /><button onClick={handleLogin} className="btn-primary">MASUK</button><button onClick={()=>setShowLoginModal(false)} style={{marginTop:'10px', background:'transparent', color:'#64748b', border:'none', textDecoration:'underline'}}>Kembali</button></div></div> ) }

  return (
    <div className="container">
        <div className="header">
            <div><span className="brand">TITANIUM</span>{isLoggedIn && <span className="role-badge">{userRole.toUpperCase()}</span>}</div>
            <div style={{display:'flex', alignItems:'center', gap:'1rem'}}>
                {isLoggedIn ? (<><span>Halo, <b>{username}</b></span><button onClick={handleLogout} className="btn-logout">Logout</button></>) : (<button onClick={()=>setShowLoginModal(true)} style={{background:'transparent', border:'1px solid #cbd5e1', padding:'5px 10px', fontSize:'0.8rem', color:'#64748b'}}>🔒 Staff Login</button>)}
            </div>
        </div>

        <div className="main-grid">
            <div>
              {/* SEARCH & FILTER BAR */}
              <div className="search-bar-container">
                  <input placeholder="🔍 Cari nama cat atau kode SKU..." value={searchTerm} onChange={(e) => setSearchTerm(e.target.value)} className="search-input" />
                  <div className="filter-group">
                      <button onClick={()=>setStockFilter('all')} className={`filter-btn ${stockFilter==='all'?'active':''}`}>Semua</button>
                      <button onClick={()=>setStockFilter('available')} className={`filter-btn ${stockFilter==='available'?'active':''}`}>Ready Stock</button>
                      <button onClick={()=>setStockFilter('low')} className={`filter-btn ${stockFilter==='low'?'active':''}`}>⚠️ Stok Menipis</button>
                  </div>
              </div>

              {/* PRODUCT GRID */}
              <div className="product-grid">
                  {filteredProducts.length === 0 ? (
                      <div style={{gridColumn:'1/-1', textAlign:'center', padding:'3rem', color:'#94a3b8'}}>Produk tidak ditemukan... 🧐</div>
                  ) : filteredProducts.map(p => (
                    <div key={p.id} className="card">
                      {p.stock < 5 && <div className="stock-critical">STOK MENIPIS</div>}
                      {isLoggedIn && userRole === 'admin' && (<div className="action-btn"><button onClick={()=>{setFormMode('edit'); setEditId(p.id); setFormData(p); formRef.current?.scrollIntoView({behavior: 'smooth'})}} className="btn-icon btn-edit">✏️</button><button onClick={()=>handleDeleteClick(p.id)} className="btn-icon btn-delete">🗑️</button></div>)}
                      {p.image_url ? (<img src={p.image_url.startsWith('http') ? p.image_url : `${API_URL}/uploads/${p.image_url}`} alt={p.name} />) : (<div style={{height:180, background:p.hex_code, borderRadius:12, marginBottom:'1rem'}}></div>)}
                      <h4 className="card-title">{p.name}</h4><div className="stock-tag">SKU: {p.sku} • Stok: {p.stock}</div><div className="card-price">Rp {p.price.toLocaleString()}</div>
                      {p.stock > 0 ? <button onClick={()=>addToCart(p)} className="btn-primary">+ Keranjang</button> : <button disabled style={{width:'100%', background:'#e2e8f0', color:'#94a3b8', marginTop:'auto'}}>Habis</button>}
                    </div>
                  ))}
              </div>
            </div>

            <div className="cart-panel">
              <h3 style={{marginTop:0}}>🛒 Keranjang</h3>
              <button onClick={() => setShowScanner(!showScanner)} style={{width:'100%', marginBottom:'1rem', background:'#334155', color:'white', display:'flex', alignItems:'center', justifyContent:'center', gap:'10px'}}>{showScanner ? '❌ Tutup Kamera' : '📸 Scan Barcode'}</button>
              {showScanner && <BarcodeScanner onResult={handleScanResult} />}
              <div className="cart-items-container">
                  {cart.length === 0 ? <p style={{color:'#94a3b8', fontStyle:'italic'}}>Belum ada barang...</p> : cart.map((i,idx) => (<div key={idx} className="cart-item"><div><div style={{fontWeight:600}}>{i.name}</div><div style={{fontSize:'0.85rem', color:'#64748b'}}>x{i.quantity} @ {i.price.toLocaleString()}</div></div><div style={{fontWeight:700}}>{(i.price*i.quantity).toLocaleString()}</div></div>))}
              </div>
              <div style={{marginTop:'auto', borderTop:'2px dashed #e2e8f0', paddingTop:'1rem'}}>
                  <div style={{display:'flex', justifyContent:'space-between', marginBottom:'1rem', fontSize:'1.2rem', fontWeight:800}}><span>Total</span><span>Rp {cart.reduce((a,c)=>a+(c.price*c.quantity),0).toLocaleString()}</span></div>
                  <button onClick={handleCheckout} className="btn-success">{isLoggedIn ? "BAYAR & CETAK" : "PESAN SEKARANG"}</button>
              </div>
            </div>
        </div>

        {isLoggedIn && userRole === 'admin' && (
          <div className="admin-section">
            <div className="admin-title">
                <div style={{display:'flex', justifyContent:'space-between', alignItems:'center', marginBottom:'1.5rem'}}>
                    <h2 style={{margin:0}}>👑 Admin Panel</h2>
                    <div style={{background:'#f1f5f9', padding:'10px', borderRadius:'8px', display:'flex', gap:'10px', alignItems:'center'}}><span style={{fontWeight:'bold', fontSize:'0.9rem'}}>📅 Filter:</span><input type="date" value={filterStartDate} onChange={e=>setFilterStartDate(e.target.value)} style={{width:'auto'}} /><span>-</span><input type="date" value={filterEndDate} onChange={e=>setFilterEndDate(e.target.value)} style={{width:'auto'}} /><button onClick={()=>{setFilterStartDate(''); setFilterEndDate('')}} style={{background:'#64748b', color:'white', fontSize:'0.8rem'}}>Reset</button><button onClick={handleDownloadExcel} className="btn-excel">📊 Excel</button></div>
                </div>
                <div style={{display:'grid', gridTemplateColumns:'repeat(4, 1fr)', gap:'1.5rem', marginBottom:'2rem'}}>
                    <div className="card" style={{borderLeft:'5px solid #2563eb'}}><div style={{color:'#64748b', fontSize:'0.9rem', fontWeight:'bold'}}>OMZET HARI INI</div><div style={{fontSize:'1.8rem', fontWeight:'800', color:'#1e293b'}}>Rp {summary.today_revenue.toLocaleString()}</div></div>
                    <div className="card" style={{borderLeft:'5px solid #22c55e'}}><div style={{color:'#64748b', fontSize:'0.9rem', fontWeight:'bold'}}>PROFIT HARI INI</div><div style={{fontSize:'1.8rem', fontWeight:'800', color:'#22c55e'}}>Rp {summary.today_profit.toLocaleString()}</div></div>
                    <div className="card" style={{borderLeft:'5px solid #8b5cf6'}}><div style={{color:'#64748b', fontSize:'0.9rem', fontWeight:'bold'}}>TRANSAKSI</div><div style={{fontSize:'1.8rem', fontWeight:'800', color:'#1e293b'}}>{summary.today_transactions} <span style={{fontSize:'1rem', color:'#94a3b8'}}>Items</span></div></div>
                    <div className="card" style={{borderLeft:'5px solid #ef4444'}}><div style={{color:'#64748b', fontSize:'0.9rem', fontWeight:'bold'}}>STOK KRITIS</div><div style={{fontSize:'1.8rem', fontWeight:'800', color:'#ef4444'}}>{summary.critical_stock} <span style={{fontSize:'1rem', color:'#94a3b8'}}>Produk</span></div></div>
                </div>
            </div>
            
            <div style={{display:'grid', gridTemplateColumns:'2fr 1fr', gap:'2rem'}}>
                <div className="card">
                    <h4 style={{marginTop:0}}>Grafik Penjualan</h4>
                    <div style={{height:300}}><ResponsiveContainer><BarChart data={chartData}><CartesianGrid strokeDasharray="3 3"/><XAxis dataKey="name"/><YAxis/><Tooltip/><Legend/><Bar dataKey="Omzet" fill="#2563eb"/><Bar dataKey="Profit" fill="#22c55e"/></BarChart></ResponsiveContainer></div>
                </div>
                <div className="card" style={{overflow:'hidden', display:'flex', flexDirection:'column'}}>
                    <h4 style={{marginTop:0, marginBottom:'1rem'}}>📜 Riwayat Transaksi (Live)</h4>
                    <div className="table-container">
                        <table>
                            <thead><tr><th>Waktu</th><th>Produk</th><th>Total</th><th>Profit</th></tr></thead>
                            <tbody>
                                {transactions.length === 0 ? <tr><td colSpan="4" style={{textAlign:'center', fontStyle:'italic'}}>Belum ada data...</td></tr> : 
                                transactions.map(t => (
                                    <tr key={t.id}>
                                        <td style={{fontSize:'0.8rem'}}>{new Date(t.order_date).toLocaleTimeString()}</td>
                                        <td style={{fontWeight:'600'}}>{t.product_name}<br/><span style={{fontSize:'0.75rem', color:'#64748b'}}>x{t.quantity}</span></td>
                                        <td style={{color:'#2563eb'}}>Rp {t.total_price.toLocaleString()}</td>
                                        <td style={{color:'#22c55e', fontWeight:'bold'}}>Rp {t.total_profit.toLocaleString()}</td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </div>
            </div>
            
            <div style={{marginTop:'2rem'}}>
                <div ref={formRef} className="card">
                    <h4 style={{marginTop:0, marginBottom:'1.5rem'}}>📦 {formMode==='edit'?'Edit Produk':'Input Produk Baru'}</h4>
                    <form onSubmit={handleSubmitProduct} className="form-grid">
                        <div><label style={{fontSize:12, fontWeight:'bold'}}>Nama Produk</label><input value={formData.name} onChange={e=>setFormData({...formData, name:e.target.value})} required /></div>
                        <div><label style={{fontSize:12, fontWeight:'bold'}}>SKU / Kode</label><input value={formData.sku} onChange={e=>setFormData({...formData, sku:e.target.value})} required /></div>
                        <div><label style={{fontSize:12, fontWeight:'bold'}}>Harga Jual</label><input type="number" value={formData.price} onChange={e=>setFormData({...formData, price:e.target.value})} required /></div>
                        <div><label style={{fontSize:12, fontWeight:'bold'}}>Harga Modal</label><input type="number" value={formData.capital_price} onChange={e=>setFormData({...formData, capital_price:e.target.value})} required /></div>
                        <div><label style={{fontSize:12, fontWeight:'bold'}}>Stok Awal</label><input type="number" value={formData.stock} onChange={e=>setFormData({...formData, stock:e.target.value})} required /></div>
                        <div><label style={{fontSize:12, fontWeight:'bold'}}>Warna</label><div style={{display:'flex', gap:10}}><input type="color" value={formData.hex_code} onChange={e=>setFormData({...formData, hex_code:e.target.value})} style={{height:42, width:60, padding:2}}/><input value={formData.hex_code} onChange={e=>setFormData({...formData, hex_code:e.target.value})} /></div></div>
                        <div style={{gridColumn:'span 2'}}><label style={{fontSize:12, fontWeight:'bold'}}>Upload Foto</label><input type="file" onChange={e=>setImageFile(e.target.files[0])} style={{background:'white'}} /></div>
                        <button type="submit" className="btn-primary" style={{gridColumn:'span 2', background: formMode==='edit'?'#f59e0b':'#2563eb'}}>{formMode==='edit'?'UPDATE PRODUK':'SIMPAN PRODUK'}</button>
                    </form>
                </div>
            </div>
          </div>
        )}
    </div>
  )
}
export default App