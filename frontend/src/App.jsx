import { useState, useEffect, useRef } from 'react'
import { BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer } from 'recharts'
import './App.css'

function App() {
  // --- KONFIGURASI URL BACKEND (SUDAH ONLINE) ---
  // Ini alamat dari Ngrok Backend Anda (sesuai screenshot)
  // KEMBALIKAN KE LOCALHOST DULU
  const API_URL = 'http://localhost:8080'

  // --- STATE ---
  const [products, setProducts] = useState([])
  const [history, setHistory] = useState([])
  const [cart, setCart] = useState([])
  
  const [isLoading, setIsLoading] = useState(false)
  const [isLoggedIn, setIsLoggedIn] = useState(false)
  const [username, setUsername] = useState('')
  const [password, setPassword] = useState('')

  // FORM STATE
  const [formMode, setFormMode] = useState('add') 
  const [editId, setEditId] = useState(null)      
  const [formData, setFormData] = useState({
    sku: '', name: '', price: '', stock: '', description: '', capital_price: '', hex_code: '#000000'
  })
  const [imageFile, setImageFile] = useState(null)
  const formRef = useRef(null)

  // Visualizer State
  const [selectedColor, setSelectedColor] = useState('#333')
  const [selectedName, setSelectedName] = useState('Pilih Warna')

  // --- EFFECT ---
  useEffect(() => {
    const savedUser = localStorage.getItem('user_role')
    if (savedUser === 'admin') {
      setIsLoggedIn(true)
      fetchHistory() 
    }
    fetchProducts()
  }, [])

  // --- API CALLS (DENGAN HEADER NGROK BIAR GAK BLOCKED) ---
  // Kita tambah header 'ngrok-skip-browser-warning' agar API langsung tembus tanpa halaman peringatan
  const fetchWithNgrok = async (url, options = {}) => {
    const headers = {
      ...options.headers,
      'ngrok-skip-browser-warning': 'true' 
    }
    return fetch(url, { ...options, headers })
  }

  const fetchProducts = () => {
    setIsLoading(true)
    fetchWithNgrok(`${API_URL}/products`)
      .then(res => res.json())
      .then(data => {
        setProducts(data || [])
        if(data && data.length > 0 && selectedName === 'Pilih Warna') {
           setSelectedColor(data[0].hex_code); setSelectedName(data[0].name)
        }
      })
      .catch(err => console.error("Gagal ambil produk:", err))
      .finally(() => setIsLoading(false))
  }

  const fetchHistory = () => fetchWithNgrok(`${API_URL}/history`).then(r=>r.json()).then(d=>setHistory(d||[]))

  // --- LOGIKA KERANJANG & CHECKOUT ---
  const addToCart = (p) => {
    const exist = cart.find(i => i.product_id === p.id)
    if (exist) setCart(cart.map(i => i.product_id === p.id ? { ...i, quantity: i.quantity + 1 } : i))
    else setCart([...cart, { product_id: p.id, name: p.name, price: p.price, quantity: 1 }])
  }

  const handleCheckout = async () => {
    if (!cart.length) return alert("Keranjang kosong!")
    if (!confirm("Bayar sekarang?")) return
    setIsLoading(true)
    try {
      const res = await fetchWithNgrok(`${API_URL}/order`, {
        method: 'POST', 
        headers: { 'Content-Type': 'application/json' }, 
        body: JSON.stringify(cart)
      })
      if (res.ok) { alert("Sukses!"); setCart([]); fetchProducts(); if(isLoggedIn) fetchHistory(); }
      else alert("Gagal transaksi")
    } catch(e) { alert("Error") } finally { setIsLoading(false) }
  }

  // --- LOGIKA CRUD (ADMIN) ---
  const handleEditClick = (p) => {
    setFormMode('edit')
    setEditId(p.id)
    setFormData({ sku: p.sku, name: p.name, price: p.price, stock: p.stock, description: p.description, capital_price: p.capital_price, hex_code: p.hex_code })
    setImageFile(null)
    formRef.current?.scrollIntoView({ behavior: 'smooth' })
  }

  const handleCancelEdit = () => {
    setFormMode('add'); setEditId(null); setImageFile(null)
    setFormData({ sku: '', name: '', price: '', stock: '', description: '', capital_price: '', hex_code: '#000000' })
  }

  const handleSubmitProduct = async (e) => {
    e.preventDefault()
    const payload = new FormData()
    Object.keys(formData).forEach(key => payload.append(key, formData[key]))
    if (imageFile) payload.append('image', imageFile)
    if (formMode === 'edit') payload.append('id', editId)

    const url = formMode === 'edit' ? `${API_URL}/product/edit` : `${API_URL}/product/add`
    setIsLoading(true)
    try {
      // Khusus FormData jangan set Content-Type manual, biarkan browser atur boundary
      const res = await fetch(url, { 
        method: 'POST', 
        headers: { 'ngrok-skip-browser-warning': 'true' },
        body: payload 
      })
      if (res.ok) { alert("Berhasil!"); handleCancelEdit(); fetchProducts(); }
      else { alert("Gagal: " + await res.text()) }
    } catch (err) { alert("Error server") } finally { setIsLoading(false) }
  }

  const handleDeleteClick = async (id) => {
    if(!confirm("Yakin hapus?")) return
    setIsLoading(true)
    try {
      const res = await fetchWithNgrok(`${API_URL}/product/delete?id=${id}`, { method: 'POST' })
      if(res.ok) { alert("Terhapus!"); fetchProducts(); }
      else alert("Gagal: " + await res.text())
    } catch(e) { alert("Error") } finally { setIsLoading(false) }
  }

  const handleLogin = async (e) => {
    e.preventDefault()
    const res = await fetchWithNgrok(`${API_URL}/login`, { 
      method: 'POST', 
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({username, password}) 
    })
    if(res.ok) { setIsLoggedIn(true); localStorage.setItem('user_role', 'admin'); fetchHistory(); }
    else alert("Gagal Login")
  }
  const handleLogout = () => { setIsLoggedIn(false); localStorage.removeItem('user_role'); }

  // --- LOGIKA CHART ---
  const chartData = history.reduce((acc, curr) => {
    const date = curr.date.substring(0, 10) 
    const existing = acc.find(item => item.name === date)
    if (existing) {
      existing.Omzet += curr.total_price
      existing.Profit += (curr.total_profit || 0)
    } else {
      acc.push({ name: date, Omzet: curr.total_price, Profit: (curr.total_profit || 0) })
    }
    return acc
  }, []).reverse()

  const totalOmzet = history.reduce((a,c) => a+c.total_price, 0)
  const totalProfit = history.reduce((a,c) => a+(c.total_profit||0), 0)
  const totalCart = cart.reduce((a,c) => a+(c.price*c.quantity), 0)

  return (
    <div style={{ padding: '20px', fontFamily: 'Segoe UI, sans-serif', maxWidth: '1200px', margin: 'auto', textAlign:'center' }}>
      <h1 style={{color:'#333'}}>TITANIUM WHOLESALE</h1>
      {isLoading && <div style={{position:'fixed', top:10, right:10, background:'gold', padding:'5px 15px', borderRadius:5, zIndex:999}}>⏳ Loading...</div>}

      <div style={{display:'flex', gap:'30px', flexWrap:'wrap-reverse', justifyContent:'center'}}>
        
        {/* KIRI: KATALOG */}
        <div style={{flex: 3, minWidth:'300px'}}>
          <div style={{ display: 'flex', gap: '15px', justifyContent: 'center', flexWrap: 'wrap' }}>
            {products.map(p => (
              <div key={p.id} style={{ border: '1px solid #ddd', padding: '15px', borderRadius: '10px', width: '200px', background: 'white', position:'relative', boxShadow:'0 2px 5px rgba(0,0,0,0.05)' }}>
                {isLoggedIn && (
                  <div style={{position:'absolute', top:5, right:5, display:'flex', gap:5}}>
                    <button onClick={()=>handleEditClick(p)} style={{background:'#ffc107', border:'none', cursor:'pointer', borderRadius:'3px'}}>✏️</button>
                    <button onClick={()=>handleDeleteClick(p.id)} style={{background:'#dc3545', color:'white', border:'none', cursor:'pointer', borderRadius:'3px'}}>🗑️</button>
                  </div>
                )}
                {/* GAMBAR DARI URL PUBLIK */}
                {p.image_url ? 
                  <img src={`${API_URL}/uploads/${p.image_url}`} style={{width:'100%', height:'120px', objectFit:'cover', borderRadius:5}} /> : 
                  <div style={{width:'100%', height:'120px', background:p.hex_code, borderRadius:5}}></div>
                }
                <h4 style={{margin:'10px 0 5px'}}>{p.name}</h4>
                <div style={{fontSize:'12px', color:'#777'}}>{p.sku}</div>
                <div style={{fontSize:'14px'}}>Stok: {p.stock}</div>
                <div style={{color:'green', fontWeight:'bold', margin:'5px 0'}}>Rp {p.price.toLocaleString()}</div>
                {p.stock > 0 ? 
                  <button onClick={()=>addToCart(p)} style={{background:'#333', color:'white', padding:'8px', width:'100%', border:'none', cursor:'pointer', marginTop:5}}>+ Keranjang</button> : 
                  <span style={{color:'red', fontWeight:'bold'}}>HABIS</span>
                }
              </div>
            ))}
          </div>
        </div>

        {/* KANAN: KERANJANG */}
        <div style={{flex: 1, minWidth:'250px', border:'2px solid #333', borderRadius:'10px', padding:'15px', background:'#fafafa', height:'fit-content'}}>
          <h3>🛒 Keranjang</h3>
          {cart.map((i,idx) => (
             <div key={idx} style={{display:'flex', justifyContent:'space-between', borderBottom:'1px solid #eee', padding:'5px 0'}}>
               <span>{i.name} x{i.quantity}</span><b>{(i.price*i.quantity).toLocaleString()}</b>
             </div>
          ))}
          <div style={{textAlign:'right', fontWeight:'bold', marginTop:10}}>Total: Rp {totalCart.toLocaleString()}</div>
          <button onClick={handleCheckout} style={{width:'100%', background:'green', color:'white', padding:10, border:'none', marginTop:10, cursor:'pointer'}}>CHECKOUT</button>
        </div>
      </div>

      <hr style={{margin:'40px 0'}}/>

      {/* AREA ADMIN */}
      <div style={{ background: '#f8f9fa', padding: '30px', borderRadius: '15px', textAlign:'left' }}>
        {!isLoggedIn ? (
          <div style={{textAlign:'center'}}>
             <h3>🔒 Staff Login</h3>
             <input placeholder="Username" onChange={e=>setUsername(e.target.value)} style={{padding:8, margin:5}} />
             <input type="password" placeholder="Password" onChange={e=>setPassword(e.target.value)} style={{padding:8, margin:5}} />
             <button onClick={handleLogin} style={{padding:'8px 20px', background:'black', color:'white'}}>Login</button>
          </div>
        ) : (
          <div>
            <div style={{display:'flex', justifyContent:'space-between', marginBottom:20}}><h3>Executive Dashboard</h3><button onClick={handleLogout} style={{background:'red', color:'white', border:'none', padding:'5px 15px'}}>Logout</button></div>
            
            <div style={{background:'white', padding:'20px', borderRadius:'10px', marginBottom:'30px', boxShadow:'0 2px 5px rgba(0,0,0,0.1)'}}>
              <h4>📈 Tren Penjualan Harian</h4>
              <div style={{width: '100%', height: 300}}>
                <ResponsiveContainer>
                  <BarChart data={chartData}>
                    <CartesianGrid strokeDasharray="3 3" />
                    <XAxis dataKey="name" />
                    <YAxis />
                    <Tooltip />
                    <Legend />
                    <Bar dataKey="Omzet" fill="#007bff" name="Omzet" />
                    <Bar dataKey="Profit" fill="#28a745" name="Profit" />
                  </BarChart>
                </ResponsiveContainer>
              </div>
            </div>

            <div ref={formRef} style={{background:'white', padding:20, borderRadius:10, border:'1px solid #ddd', marginBottom:30}}>
              <h4 style={{color: formMode==='edit' ? '#e67e22' : '#333'}}>
                {formMode === 'edit' ? `✏️ Sedang Mengedit: ID ${editId}` : '➕ Input Produk Baru'}
              </h4>
              <form onSubmit={handleSubmitProduct} style={{display:'grid', gridTemplateColumns:'1fr 1fr', gap:10}}>
                <input placeholder="SKU" value={formData.sku} onChange={e=>setFormData({...formData, sku:e.target.value})} required style={{padding:8}}/>
                <input placeholder="Nama" value={formData.name} onChange={e=>setFormData({...formData, name:e.target.value})} required style={{padding:8}}/>
                <input type="number" placeholder="Harga Jual" value={formData.price} onChange={e=>setFormData({...formData, price:e.target.value})} required style={{padding:8}}/>
                <input type="number" placeholder="Modal" value={formData.capital_price} onChange={e=>setFormData({...formData, capital_price:e.target.value})} required style={{padding:8}}/>
                <input type="number" placeholder="Stok" value={formData.stock} onChange={e=>setFormData({...formData, stock:e.target.value})} required style={{padding:8}}/>
                <input type="color" value={formData.hex_code} onChange={e=>setFormData({...formData, hex_code:e.target.value})} title="Warna" style={{height:40}}/>
                <div style={{gridColumn:'span 2'}}>
                  <label>Foto ({formMode === 'edit' ? 'Biarkan kosong jika tidak ganti' : 'Wajib Upload'}):</label>
                  <input type="file" onChange={e=>setImageFile(e.target.files[0])} />
                </div>
                <textarea placeholder="Deskripsi" value={formData.description} onChange={e=>setFormData({...formData, description:e.target.value})} style={{gridColumn:'span 2', padding:8}}></textarea>
                {formMode === 'edit' ? (
                   <div style={{gridColumn:'span 2', display:'flex', gap:10}}>
                     <button type="submit" style={{flex:1, background:'#e67e22', color:'white', border:'none', padding:10, cursor:'pointer'}}>UPDATE</button>
                     <button type="button" onClick={handleCancelEdit} style={{flex:1, background:'#95a5a6', color:'white', border:'none', padding:10, cursor:'pointer'}}>BATAL</button>
                   </div>
                ) : (
                   <button type="submit" style={{gridColumn:'span 2', background:'#007bff', color:'white', border:'none', padding:10, cursor:'pointer'}}>SIMPAN BARU</button>
                )}
              </form>
            </div>

            <div style={{display:'flex', gap:20, marginBottom:20}}>
               <div style={{padding:15, background:'white', borderLeft:'4px solid blue', flex:1}}>Omzet: <b>Rp {totalOmzet.toLocaleString()}</b></div>
               <div style={{padding:15, background:'white', borderLeft:'4px solid green', flex:1}}>Profit: <b>Rp {totalProfit.toLocaleString()}</b></div>
            </div>
            <table style={{width:'100%', background:'white', fontSize:14}}>
              <thead><tr style={{background:'#eee'}}><th>Tgl</th><th>Produk</th><th>Qty</th><th>Omzet</th><th>Cuan</th></tr></thead>
              <tbody>{history.map(h=>(<tr key={h.id}><td>{h.date.substring(0,16)}</td><td>{h.product_name}</td><td>{h.quantity}</td><td>Rp {h.total_price.toLocaleString()}</td><td style={{color:'green'}}>Rp {h.total_profit.toLocaleString()}</td></tr>))}</tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  )
}

export default App