import { useState, useEffect, useRef } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import jsPDF from 'jspdf'
import autoTable from 'jspdf-autotable'
import { BarcodeScanner } from './Scanner'
import './App.css'

function App() {
  // Kalau ada di Vercel (Production), pakai URL Server. Kalau di Laptop, pakai Localhost.
  const API_URL = import.meta.env.VITE_API_URL || 'http://localhost:8080'

  // --- STATE ---
  const [products, setProducts] = useState([])
  const [history, setHistory] = useState([])
  const [cart, setCart] = useState([])
  const [isLoading, setIsLoading] = useState(false)
  const [showScanner, setShowScanner] = useState(false)

  // AUTH & VIEW STATE
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [showLoginModal, setShowLoginModal] = useState(false) // State untuk buka/tutup form login
  const [userRole, setUserRole] = useState('')
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  // ADMIN STATE
  const [newUsername, setNewUsername] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [newRole, setNewRole] = useState('staff')
  const [formMode, setFormMode] = useState('add')
  const [editId, setEditId] = useState(null)
  const [formData, setFormData] = useState({
    sku: '', name: '', price: '', stock: '', description: '', capital_price: '', hex_code: '#e2e8f0'
  })
  const [imageFile, setImageFile] = useState(null)
  const formRef = useRef(null)

  // --- EFFECT ---
  useEffect(() => {
    const savedRole = localStorage.getItem('user_role')
    const savedName = localStorage.getItem('user_name')
    if (savedRole) {
      setIsLoggedIn(true); setUserRole(savedRole); setUsername(savedName || 'Staff')
      if (savedRole === 'admin') fetchHistory()
    }
    fetchProducts()
  }, [])

  const fetchProducts = () => { setIsLoading(true); fetch(`${API_URL}/products`).then(r => r.json()).then(d => setProducts(d || [])).finally(() => setIsLoading(false)) }
  const fetchHistory = () => fetch(`${API_URL}/history`).then(r => r.json()).then(d => setHistory(d || []))

  // --- FEATURES ---
  const handleDownloadExcel = () => window.open(`${API_URL}/report/excel`, '_blank')

  const handlePrintInvoice = (cartData, totalPayment) => {
    const doc = new jsPDF()
    // Nama Kasir: Jika login pakai username, jika tidak pakai "Pelanggan Mandiri"
    const cashierName = isLoggedIn ? username : "Pelanggan Mandiri"

    doc.setFontSize(18); doc.text("TITANIUM PAINTS", 105, 20, { align: "center" })
    doc.setFontSize(10); doc.text("Jl. Raya Teknologi No. 1, Silicon Valley", 105, 26, { align: "center" })
    doc.text("============================================", 105, 30, { align: "center" })
    doc.text(`Kasir: ${cashierName}`, 14, 40)
    doc.text(`Tanggal: ${new Date().toLocaleString()}`, 14, 45)

    const tableRows = cartData.map(item => [
      item.name, item.quantity.toString(),
      `Rp ${item.price.toLocaleString()}`,
      `Rp ${(item.price * item.quantity).toLocaleString()}`
    ])

    autoTable(doc, {
      startY: 50, head: [["Produk", "Qty", "Harga", "Subtotal"]],
      body: tableRows, theme: 'grid', styles: { fontSize: 10 },
      headStyles: { fillColor: [37, 99, 235] }
    })

    const finalY = (doc.lastAutoTable ? doc.lastAutoTable.finalY : 100) + 10
    doc.setFontSize(12); doc.text(`TOTAL BAYAR: Rp ${totalPayment.toLocaleString()}`, 195, finalY, { align: "right" })
    doc.save(`Struk_Titanium_${Date.now()}.pdf`)
  }

  const handleCheckout = async () => {
    if (!cart.length) return alert("Keranjang kosong!")
    if (!confirm("Proses pesanan ini?")) return
    setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/order`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cart)
      })
      if (res.ok) {
        const totalAmount = cart.reduce((a, c) => a + (c.price * c.quantity), 0)
        handlePrintInvoice(cart, totalAmount)
        alert("Pesanan Berhasil! Silakan ambil struk.")
        setCart([]); fetchProducts(); if (userRole === 'admin') fetchHistory();
      } else {
        const errMsg = await res.text(); alert("Gagal: " + errMsg);
      }
    } catch (e) { alert("Error Koneksi") } finally { setIsLoading(false) }
  }

  const handleScanResult = (skuResult) => {
    const foundProduct = products.find(p => p.sku === skuResult);
    if (foundProduct) {
      addToCart(foundProduct);
      alert(`Produk Ditemukan: ${foundProduct.name}`);
      setShowScanner(false);
    } else {
      console.log("Barang tidak dikenal: " + skuResult);
    }
  }

  // --- AUTH LOGIC ---
  const handleLogin = async (e) => {
    e.preventDefault(); setIsLoading(true)
    try {
      const res = await fetch(`${API_URL}/login`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username, password }) })
      if (res.ok) {
        const data = await res.json();
        setIsLoggedIn(true);
        setUserRole(data.role);
        localStorage.setItem('user_role', data.role);
        localStorage.setItem('user_name', username);
        setShowLoginModal(false); // Tutup modal login
        if (data.role === 'admin') fetchHistory()
      } else { alert("Username/Password Salah") }
    } catch (err) { alert("Error Server") } finally { setIsLoading(false) }
  }

  const handleLogout = () => {
    setIsLoggedIn(false); setUserRole(''); setUsername(''); setCart([]);
    localStorage.removeItem('user_role'); localStorage.removeItem('user_name');
    setHistory([]);
    setShowLoginModal(false);
  }

  const addToCart = (p) => {
    const exist = cart.find(i => i.product_id === p.id);
    if (exist) setCart(cart.map(i => i.product_id === p.id ? { ...i, quantity: i.quantity + 1 } : i));
    else setCart([...cart, { product_id: p.id, name: p.name, price: p.price, quantity: 1 }])
  }

  // --- ADMIN CRUD ---
  const handleSubmitProduct = async (e) => {
    e.preventDefault(); const payload = new FormData();
    Object.keys(formData).forEach(k => payload.append(k, formData[k]));
    if (imageFile) payload.append('image', imageFile);
    if (formMode === 'edit') payload.append('id', editId);

    const url = formMode === 'edit' ? `${API_URL}/product/edit` : `${API_URL}/product/add`;
    const res = await fetch(url, { method: 'POST', body: payload });
    if (res.ok) { alert("Disimpan!"); setFormMode('add'); setFormData({ sku: '', name: '', price: '', stock: '', description: '', capital_price: '', hex_code: '#e2e8f0' }); fetchProducts(); }
    else { alert("Gagal Simpan"); }
  }

  const handleDeleteClick = async (id) => { if (!confirm("Hapus?")) return; const res = await fetch(`${API_URL}/product/delete?id=${id}`, { method: 'POST' }); if (res.ok) { alert("Terhapus!"); fetchProducts(); } else { alert("Gagal: Produk ada di history"); } }
  const handleRegisterUser = async (e) => { e.preventDefault(); if (!confirm(`Daftarkan user baru?`)) return; const res = await fetch(`${API_URL}/register`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ username: newUsername, password: newPassword, role: newRole }) }); if (res.ok) { alert("User Berhasil Dibuat!"); setNewUsername(''); setNewPassword(''); } else { alert("Gagal"); } }

  const chartData = history.reduce((acc, curr) => { const d = curr.date.substring(0, 10); const e = acc.find(i => i.name === d); if (e) { e.Omzet += curr.total_price; e.Profit += (curr.total_profit || 0) } else { acc.push({ name: d, Omzet: curr.total_price, Profit: (curr.total_profit || 0) }) }; return acc }, []).reverse()

  // --- TAMPILAN LOGIN MODAL ---
  if (showLoginModal) {
    return (
      <div className="container">
        <div className="login-box">
          <h1 className="brand">STAFF AREA</h1>
          <p style={{ color: '#64748b', marginBottom: '2rem' }}>Khusus Karyawan & Pimpinan</p>
          <input placeholder="Username" onChange={e => setUsername(e.target.value)} style={{ marginBottom: '1rem' }} />
          <input type="password" placeholder="Password" onChange={e => setPassword(e.target.value)} style={{ marginBottom: '1rem' }} />
          <button onClick={handleLogin} className="btn-primary" style={{ padding: '12px' }}>MASUK</button>
          <button onClick={() => setShowLoginModal(false)} style={{ marginTop: '10px', background: 'transparent', color: '#64748b', border: 'none', textDecoration: 'underline' }}>Kembali ke Toko</button>
        </div>
      </div>
    )
  }

  // --- TAMPILAN UTAMA (TOKO & DASHBOARD) ---
  return (
    <div className="container">
      {/* HEADER: Berubah tergantung Login/Belum */}
      <div className="header">
        <div>
          <span className="brand">TITANIUM</span>
          {isLoggedIn && <span className="role-badge">{userRole.toUpperCase()}</span>}
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
          {isLoggedIn ? (
            <>
              <span>Halo, <b>{username}</b></span>
              <button onClick={handleLogout} className="btn-logout">Logout</button>
            </>
          ) : (
            // Tombol rahasia staff
            <button onClick={() => setShowLoginModal(true)} style={{ background: 'transparent', border: '1px solid #cbd5e1', padding: '5px 10px', fontSize: '0.8rem', color: '#64748b' }}>
              🔒 Staff Login
            </button>
          )}
        </div>
      </div>

      {!isLoggedIn && (
        <div style={{ marginBottom: '20px', padding: '20px', background: '#dbeafe', borderRadius: '10px', textAlign: 'center', color: '#1e40af' }}>
          👋 <b>Selamat Datang!</b> Silakan pilih cat yang Anda inginkan dan lakukan pemesanan mandiri.
        </div>
      )}

      <div className="main-grid">
        {/* KATALOG PRODUK */}
        <div>
          <div className="product-grid">
            {products.map(p => (
              <div key={p.id} className="card">
                {p.stock < 5 && <div className="stock-critical">STOK MENIPIS</div>}

                {/* EDIT & DELETE CUMA BUAT ADMIN */}
                {isLoggedIn && userRole === 'admin' && (
                  <div className="action-btn">
                    <button onClick={() => { setFormMode('edit'); setEditId(p.id); setFormData(p); formRef.current?.scrollIntoView({ behavior: 'smooth' }) }} className="btn-icon btn-edit">✏️</button>
                    <button onClick={() => handleDeleteClick(p.id)} className="btn-icon btn-delete">🗑️</button>
                  </div>
                )}

                {p.image_url ? (
                  <img
                    src={p.image_url.startsWith('http') ? p.image_url : `${API_URL}/uploads/${p.image_url}`}
                    alt={p.name}
                  />
                ) : (
                  <div style={{ height: 140, background: p.hex_code, borderRadius: 8, marginBottom: '1rem' }}></div>
                )}
                <h4 className="card-title">{p.name}</h4>
                <div className="stock-tag">SKU: {p.sku} • Stok: {p.stock}</div>

                {/* HARGA */}
                <div className="card-price">Rp {p.price.toLocaleString()}</div>
                {/* Harga Modal disembunyikan untuk pembeli */}

                {p.stock > 0 ?
                  <button onClick={() => addToCart(p)} className="btn-primary">+ Keranjang</button>
                  : <button disabled style={{ width: '100%', background: '#e2e8f0', color: '#94a3b8', marginTop: 10 }}>Habis</button>
                }
              </div>
            ))}
          </div>
        </div>

        {/* KERANJANG BELANJA */}
        <div className="cart-panel">
          <h3 style={{ marginTop: 0 }}>🛒 Keranjang</h3>

          <button
            onClick={() => setShowScanner(!showScanner)}
            style={{ width: '100%', marginBottom: '1rem', background: '#334155', color: 'white', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '10px' }}
          >
            {showScanner ? '❌ Tutup Kamera' : '📸 Scan Barcode'}
          </button>

          {showScanner && <BarcodeScanner onResult={handleScanResult} />}

          {cart.length === 0 ? <p style={{ color: '#94a3b8', fontStyle: 'italic' }}>Belum ada barang...</p> :
            cart.map((i, idx) => (
              <div key={idx} className="cart-item">
                <div>
                  <div style={{ fontWeight: 600 }}>{i.name}</div>
                  <div style={{ fontSize: '0.85rem', color: '#64748b' }}>x{i.quantity} @ {i.price.toLocaleString()}</div>
                </div>
                <div style={{ fontWeight: 700 }}>
                  {(i.price * i.quantity).toLocaleString()}
                </div>
              </div>
            ))
          }

          <div style={{ marginTop: '1.5rem', borderTop: '2px dashed #e2e8f0', paddingTop: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '1rem', fontSize: '1.2rem', fontWeight: 800 }}>
              <span>Total</span>
              <span>Rp {cart.reduce((a, c) => a + (c.price * c.quantity), 0).toLocaleString()}</span>
            </div>
            <button onClick={handleCheckout} className="btn-success">
              {isLoggedIn ? "BAYAR & CETAK" : "PESAN SEKARANG"}
            </button>
          </div>
        </div>
      </div>

      {/* ADMIN SECTION: HANYA MUNCUL JIKA LOGIN ADMIN */}
      {isLoggedIn && userRole === 'admin' && (
        <div className="admin-section">
          <div className="admin-title">
            <h2 style={{ margin: 0 }}>👑 Admin Panel</h2>
            <button onClick={handleDownloadExcel} className="btn-excel">📊 Download Laporan Excel</button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: '2fr 1fr', gap: '2rem' }}>
            <div className="card">
              <h4 style={{ marginTop: 0 }}>Grafik Penjualan</h4>
              <div style={{ height: 300 }}><ResponsiveContainer><BarChart data={chartData}><CartesianGrid strokeDasharray="3 3" /><XAxis dataKey="name" /><YAxis /><Tooltip /><Legend /><Bar dataKey="Omzet" fill="#2563eb" /><Bar dataKey="Profit" fill="#22c55e" /></BarChart></ResponsiveContainer></div>
            </div>

            <div className="card">
              <h4 style={{ marginTop: 0 }}>Tambah Staff</h4>
              <input placeholder="Username Baru" value={newUsername} onChange={e => setNewUsername(e.target.value)} style={{ marginBottom: 10 }} />
              <input placeholder="Password" value={newPassword} onChange={e => setNewPassword(e.target.value)} style={{ marginBottom: 10 }} />
              <select value={newRole} onChange={e => setNewRole(e.target.value)} style={{ marginBottom: 15 }}><option value="staff">Staff Kasir</option><option value="admin">Administrator</option></select>
              <button onClick={handleRegisterUser} className="btn-primary" style={{ background: '#7c3aed' }}>Rekrut Pegawai</button>
            </div>
          </div>

          <div ref={formRef} className="card" style={{ marginTop: '2rem' }}>
            <h4 style={{ marginTop: 0, marginBottom: '1.5rem' }}>📦 {formMode === 'edit' ? 'Edit Produk' : 'Input Produk Baru'}</h4>
            <form onSubmit={handleSubmitProduct} className="form-grid">
              <div><label style={{ fontSize: 12, fontWeight: 'bold' }}>Nama Produk</label><input value={formData.name} onChange={e => setFormData({ ...formData, name: e.target.value })} required /></div>
              <div><label style={{ fontSize: 12, fontWeight: 'bold' }}>SKU / Kode</label><input value={formData.sku} onChange={e => setFormData({ ...formData, sku: e.target.value })} required /></div>
              <div><label style={{ fontSize: 12, fontWeight: 'bold' }}>Harga Jual</label><input type="number" value={formData.price} onChange={e => setFormData({ ...formData, price: e.target.value })} required /></div>
              <div><label style={{ fontSize: 12, fontWeight: 'bold' }}>Harga Modal</label><input type="number" value={formData.capital_price} onChange={e => setFormData({ ...formData, capital_price: e.target.value })} required /></div>
              <div><label style={{ fontSize: 12, fontWeight: 'bold' }}>Stok Awal</label><input type="number" value={formData.stock} onChange={e => setFormData({ ...formData, stock: e.target.value })} required /></div>
              <div><label style={{ fontSize: 12, fontWeight: 'bold' }}>Warna</label><div style={{ display: 'flex', gap: 10 }}><input type="color" value={formData.hex_code} onChange={e => setFormData({ ...formData, hex_code: e.target.value })} style={{ height: 42, width: 60, padding: 2 }} /><input value={formData.hex_code} onChange={e => setFormData({ ...formData, hex_code: e.target.value })} /></div></div>
              <div style={{ gridColumn: 'span 2' }}><label style={{ fontSize: 12, fontWeight: 'bold' }}>Upload Foto</label><input type="file" onChange={e => setImageFile(e.target.files[0])} style={{ background: 'white' }} /></div>
              <button type="submit" className="btn-primary" style={{ gridColumn: 'span 2', background: formMode === 'edit' ? '#f59e0b' : '#2563eb' }}>{formMode === 'edit' ? 'UPDATE PRODUK' : 'SIMPAN PRODUK'}</button>
            </form>
          </div>
        </div>
      )}
    </div>
  )
}

export default App