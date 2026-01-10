package main

import (
	"database/sql"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"net/http"
	"os"
	"path/filepath"
	"time"

	_ "github.com/go-sql-driver/mysql"
)

// --- STRUKTUR DATA ---
type Product struct {
	ID           int     `json:"id"`
	SKU          string  `json:"sku"`
	Name         string  `json:"name"`
	HexCode      string  `json:"hex_code"`
	Price        float64 `json:"price"`
	Stock        int     `json:"stock"`
	Description  string  `json:"description"`
	CapitalPrice float64 `json:"capital_price"`
	ImageURL     string  `json:"image_url"`
}

type CartItem struct {
	ProductID int     `json:"product_id"`
	Quantity  int     `json:"quantity"`
	Price     float64 `json:"price"` // Tambahan untuk keamanan harga
}

type LoginRequest struct {
	Username string `json:"username"`
	Password string `json:"password"`
}

var db *sql.DB

func main() {
	var err error

	// 1. KONEKSI DATABASE (Pastikan XAMPP Nyala)
	// Format: username:password@tcp(host:port)/nama_db
	dsn := "root:@tcp(127.0.0.1:3306)/titanium_paints"
	db, err = sql.Open("mysql", dsn)
	if err != nil {
		log.Fatal("Gagal konek DB:", err)
	}
	defer db.Close()

	// Cek koneksi
	if err := db.Ping(); err != nil {
		log.Fatal("Database tidak merespon! Pastikan XAMPP/MySQL nyala:", err)
	}

	// 2. ROUTING API
	http.HandleFunc("/products", handleProducts)
	http.HandleFunc("/product/add", handleAddProduct)
	http.HandleFunc("/product/edit", handleEditProduct)
	http.HandleFunc("/product/delete", handleDeleteProduct)

	http.HandleFunc("/order", handleOrder)
	http.HandleFunc("/history", handleHistory)
	http.HandleFunc("/login", handleLogin)

	// 3. FILE SERVER (Untuk Gambar)
	// Memastikan folder uploads ada
	os.MkdirAll("./uploads", os.ModePerm)
	fs := http.FileServer(http.Dir("./uploads"))
	http.Handle("/uploads/", http.StripPrefix("/uploads/", fs))

	fmt.Println("========================================")
	fmt.Println("   TITANIUM BACKEND: ONLINE (NORMAL)")
	fmt.Println("   Akses di: http://localhost:8080")
	fmt.Println("========================================")

	// Jalankan Server
	log.Fatal(http.ListenAndServe(":8080", nil))
}

// --- FUNGSI CORS (PENTING BIAR GAK BLOCKED) ---
func enableCors(w *http.ResponseWriter) {
	(*w).Header().Set("Access-Control-Allow-Origin", "*") // Buka untuk semua (Localhost/Ngrok/Vercel)
	(*w).Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS, PUT, DELETE")
	(*w).Header().Set("Access-Control-Allow-Headers", "Content-Type, ngrok-skip-browser-warning")
}

// --- 1. HANDLE PRODUCTS (GET) ---
func handleProducts(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodGet {
		return
	}

	rows, err := db.Query("SELECT id, sku, name, hex_code, price, stock, description, capital_price, image_url FROM products ORDER BY id DESC")
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	defer rows.Close()

	var products []Product
	for rows.Next() {
		var p Product
		// Scan harus sesuai urutan SELECT di atas
		if err := rows.Scan(&p.ID, &p.SKU, &p.Name, &p.HexCode, &p.Price, &p.Stock, &p.Description, &p.CapitalPrice, &p.ImageURL); err != nil {
			log.Println("Error scan:", err)
			continue
		}
		products = append(products, p)
	}

	// Jika kosong, kirim array kosong [] bukan null
	if products == nil {
		products = []Product{}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(products)
}

// --- 2. HANDLE HISTORY (GET) ---
func handleHistory(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodGet {
		return
	}

	rows, err := db.Query(`
		SELECT o.id, p.name, o.quantity, o.total_price, o.total_profit, o.order_date 
		FROM orders o 
		JOIN products p ON o.product_id = p.id 
		ORDER BY o.order_date DESC
	`)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	defer rows.Close()

	type Trans struct {
		ID     int     `json:"id"`
		Name   string  `json:"product_name"`
		Qty    int     `json:"quantity"`
		Total  float64 `json:"total_price"`
		Profit float64 `json:"total_profit"`
		Date   string  `json:"date"`
	}

	var res []Trans
	for rows.Next() {
		var t Trans
		// Handle kemungkinan total_profit null di database lama
		var profit sql.NullFloat64
		if err := rows.Scan(&t.ID, &t.Name, &t.Qty, &t.Total, &profit, &t.Date); err != nil {
			log.Println("Error history:", err)
			continue
		}
		if profit.Valid {
			t.Profit = profit.Float64
		} else {
			t.Profit = 0
		}

		res = append(res, t)
	}

	if res == nil {
		res = []Trans{}
	}
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(res)
}

// --- 3. HANDLE ADD PRODUCT (POST) ---
func handleAddProduct(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	} // Preflight check
	if r.Method != http.MethodPost {
		return
	}

	r.ParseMultipartForm(10 << 20) // Max 10MB

	imageName := uploadFile(r, "image") // Helper upload
	if imageName == "" {
		imageName = ""
	} // Boleh kosong kalau user gak upload

	query := `INSERT INTO products (sku, name, hex_code, price, stock, description, capital_price, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`
	_, err := db.Exec(query,
		r.FormValue("sku"), r.FormValue("name"), r.FormValue("hex_code"),
		r.FormValue("price"), r.FormValue("stock"), r.FormValue("description"),
		r.FormValue("capital_price"), imageName)

	if err != nil {
		http.Error(w, "Gagal insert: "+err.Error(), 500)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"message": "Sukses"})
}

// --- 4. HANDLE EDIT PRODUCT (POST) ---
func handleEditProduct(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		return
	}

	r.ParseMultipartForm(10 << 20)
	id := r.FormValue("id")
	newImageName := uploadFile(r, "image")

	var err error
	if newImageName != "" {
		// Update dengan gambar baru
		_, err = db.Exec(`UPDATE products SET sku=?, name=?, hex_code=?, price=?, stock=?, description=?, capital_price=?, image_url=? WHERE id=?`,
			r.FormValue("sku"), r.FormValue("name"), r.FormValue("hex_code"),
			r.FormValue("price"), r.FormValue("stock"), r.FormValue("description"),
			r.FormValue("capital_price"), newImageName, id)
	} else {
		// Update tanpa ganti gambar
		_, err = db.Exec(`UPDATE products SET sku=?, name=?, hex_code=?, price=?, stock=?, description=?, capital_price=? WHERE id=?`,
			r.FormValue("sku"), r.FormValue("name"), r.FormValue("hex_code"),
			r.FormValue("price"), r.FormValue("stock"), r.FormValue("description"),
			r.FormValue("capital_price"), id)
	}

	if err != nil {
		http.Error(w, "Gagal update: "+err.Error(), 500)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"message": "Updated"})
}

// --- 5. HANDLE DELETE PRODUCT (POST) ---
func handleDeleteProduct(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		return
	}

	id := r.URL.Query().Get("id")

	// Cek Foreign Key (Biar gak error kalau produk udah pernah dibeli)
	var count int
	db.QueryRow("SELECT COUNT(*) FROM orders WHERE product_id=?", id).Scan(&count)
	if count > 0 {
		http.Error(w, "Produk ini ada di riwayat transaksi! Tidak boleh dihapus.", 400)
		return
	}

	_, err := db.Exec("DELETE FROM products WHERE id=?", id)
	if err != nil {
		http.Error(w, "Gagal hapus: "+err.Error(), 500)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"message": "Deleted"})
}

// --- 6. HANDLE ORDER (POST) ---
func handleOrder(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	}

	var cart []CartItem
	if err := json.NewDecoder(r.Body).Decode(&cart); err != nil {
		http.Error(w, "Data error", 400)
		return
	}

	tx, _ := db.Begin()
	defer tx.Rollback() // Batal kalau ada error di tengah

	for _, item := range cart {
		var stock int
		var price, capital float64

		// Ambil data terbaru dari DB (jangan percaya harga dari frontend)
		err := tx.QueryRow("SELECT stock, price, capital_price FROM products WHERE id=?", item.ProductID).Scan(&stock, &price, &capital)

		if err != nil || stock < item.Quantity {
			http.Error(w, "Stok habis untuk salah satu barang", 400)
			return
		}

		totalPrice := price * float64(item.Quantity)
		totalProfit := (price - capital) * float64(item.Quantity)

		// Kurangi Stok
		tx.Exec("UPDATE products SET stock = stock - ? WHERE id = ?", item.Quantity, item.ProductID)
		// Catat Transaksi
		tx.Exec("INSERT INTO orders (product_id, quantity, total_price, total_profit) VALUES (?, ?, ?, ?)",
			item.ProductID, item.Quantity, totalPrice, totalProfit)
	}

	tx.Commit() // Simpan permanen
	json.NewEncoder(w).Encode(map[string]string{"message": "Transaksi Sukses"})
}

// --- 7. HANDLE LOGIN (POST) ---
func handleLogin(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	}

	var c LoginRequest
	json.NewDecoder(r.Body).Decode(&c)

	var id int
	err := db.QueryRow("SELECT id FROM users WHERE username=? AND password=?", c.Username, c.Password).Scan(&id)

	if err == nil {
		json.NewEncoder(w).Encode(map[string]string{"role": "admin"})
	} else {
		http.Error(w, "Username/Password Salah", 401)
	}
}

// --- HELPER: UPLOAD FILE ---
func uploadFile(r *http.Request, fieldName string) string {
	file, handler, err := r.FormFile(fieldName)
	if err != nil {
		return ""
	}
	defer file.Close()

	// Buat nama unik (timestamp) biar gak bentrok
	ext := filepath.Ext(handler.Filename)
	newName := fmt.Sprintf("%d%s", time.Now().UnixNano(), ext)

	dst, err := os.Create("./uploads/" + newName)
	if err != nil {
		return ""
	}
	defer dst.Close()

	io.Copy(dst, file)
	return newName
}
