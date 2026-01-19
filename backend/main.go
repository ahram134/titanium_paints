package main

import (
	"context" // WAJIB TAMBAH INI

	// Library Cloudinary
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"os"

	"github.com/cloudinary/cloudinary-go/v2"
	"github.com/cloudinary/cloudinary-go/v2/api/uploader"

	_ "github.com/go-sql-driver/mysql"
	// TAMBAHAN BARU:
	"github.com/xuri/excelize/v2"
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
	Price     float64 `json:"price"`
}

type User struct {
	ID       int    `json:"id"`
	Username string `json:"username"`
	Password string `json:"password"`
	Role     string `json:"role"` // 'admin' atau 'staff'
}

var db *sql.DB

// --- KONFIGURASI CLOUDINARY (ISI DENGAN DATA ANDA) ---
const (
	CloudName = "dmljjunng"
	APIKey    = "191438241642759"
	APISecret = "aSZhnn4p-s9l4hrr8zaN8KFg7VM"
)

func main() {
	var err error
	dsn := os.Getenv("DSN")
	if dsn == "" {
		// Kalau tidak ada (artinya lagi di laptop), pakai XAMPP lokal
		dsn = "root:@tcp(127.0.0.1:3306)/titanium_paints"
	}

	db, err = sql.Open("mysql", dsn)
	if err != nil {
		log.Fatal(err)
	}

	http.HandleFunc("/products", handleProducts)
	http.HandleFunc("/product/add", handleAddProduct)
	http.HandleFunc("/product/edit", handleEditProduct)
	http.HandleFunc("/product/delete", handleDeleteProduct)
	http.HandleFunc("/order", handleOrder)
	http.HandleFunc("/history", handleHistory)

	// FITUR BARU: AUTHENTICATION
	http.HandleFunc("/login", handleLogin)
	http.HandleFunc("/register", handleRegister) // Endpoint baru untuk tambah karyawan

	// FITUR LAPORAN EXCEL
	http.HandleFunc("/report/excel", handleExcelReport)

	os.MkdirAll("./uploads", os.ModePerm)
	fs := http.FileServer(http.Dir("./uploads"))
	http.Handle("/uploads/", http.StripPrefix("/uploads/", fs))

	fmt.Println("SERVER ON: http://localhost:8080")
	log.Fatal(http.ListenAndServe(":8080", nil))
}

func enableCors(w *http.ResponseWriter) {
	(*w).Header().Set("Access-Control-Allow-Origin", "*")
	(*w).Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS, PUT, DELETE")
	(*w).Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With")
}

// --- LOGIKA LOGIN CANGGIH (BACA DATABASE) ---
func handleLogin(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	}

	var input User
	json.NewDecoder(r.Body).Decode(&input)

	var role string
	// Cek apakah username & password cocok di database
	err := db.QueryRow("SELECT role FROM users WHERE username=? AND password=?", input.Username, input.Password).Scan(&role)

	if err == nil {
		// Jika cocok, kirim Role-nya (admin/staff) ke frontend
		json.NewEncoder(w).Encode(map[string]string{"role": role, "message": "Login Sukses"})
	} else {
		http.Error(w, "Username atau Password Salah!", 401)
	}
}

// --- FITUR BARU: REGISTRASI USER (HANYA UNTUK ADMIN) ---
func handleRegister(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	}
	if r.Method != http.MethodPost {
		return
	}

	var newUser User
	json.NewDecoder(r.Body).Decode(&newUser)

	// Validasi sederhana
	if newUser.Username == "" || newUser.Password == "" || newUser.Role == "" {
		http.Error(w, "Data tidak lengkap", 400)
		return
	}

	_, err := db.Exec("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", newUser.Username, newUser.Password, newUser.Role)
	if err != nil {
		http.Error(w, "Gagal daftar (Mungkin username sudah ada)", 500)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"message": "Karyawan Baru Terdaftar!"})
}

// --- FUNGSI LAMA (TIDAK BERUBAH) ---
func handleProducts(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodGet {
		return
	}
	rows, _ := db.Query("SELECT id, sku, name, hex_code, price, stock, description, capital_price, image_url FROM products ORDER BY id DESC")
	defer rows.Close()
	var products []Product
	for rows.Next() {
		var p Product
		rows.Scan(&p.ID, &p.SKU, &p.Name, &p.HexCode, &p.Price, &p.Stock, &p.Description, &p.CapitalPrice, &p.ImageURL)
		products = append(products, p)
	}
	if products == nil {
		products = []Product{}
	}
	json.NewEncoder(w).Encode(products)
}

func handleHistory(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodGet {
		return
	}
	rows, _ := db.Query("SELECT o.id, p.name, o.quantity, o.total_price, o.total_profit, o.order_date FROM orders o JOIN products p ON o.product_id = p.id ORDER BY o.order_date DESC")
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
		var profit sql.NullFloat64
		rows.Scan(&t.ID, &t.Name, &t.Qty, &t.Total, &profit, &t.Date)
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
	json.NewEncoder(w).Encode(res)
}

func handleAddProduct(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodPost {
		return
	}
	r.ParseMultipartForm(10 << 20)
	imageName := uploadFile(r, "image")
	db.Exec("INSERT INTO products (sku, name, hex_code, price, stock, description, capital_price, image_url) VALUES (?, ?, ?, ?, ?, ?, ?, ?)", r.FormValue("sku"), r.FormValue("name"), r.FormValue("hex_code"), r.FormValue("price"), r.FormValue("stock"), r.FormValue("description"), r.FormValue("capital_price"), imageName)
	json.NewEncoder(w).Encode(map[string]string{"message": "Sukses"})
}

func handleEditProduct(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodPost {
		return
	}
	r.ParseMultipartForm(10 << 20)
	id := r.FormValue("id")
	newImg := uploadFile(r, "image")
	if newImg != "" {
		db.Exec("UPDATE products SET sku=?, name=?, hex_code=?, price=?, stock=?, description=?, capital_price=?, image_url=? WHERE id=?", r.FormValue("sku"), r.FormValue("name"), r.FormValue("hex_code"), r.FormValue("price"), r.FormValue("stock"), r.FormValue("description"), r.FormValue("capital_price"), newImg, id)
	} else {
		db.Exec("UPDATE products SET sku=?, name=?, hex_code=?, price=?, stock=?, description=?, capital_price=? WHERE id=?", r.FormValue("sku"), r.FormValue("name"), r.FormValue("hex_code"), r.FormValue("price"), r.FormValue("stock"), r.FormValue("description"), r.FormValue("capital_price"), id)
	}
	json.NewEncoder(w).Encode(map[string]string{"message": "Updated"})
}

func handleDeleteProduct(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodPost {
		return
	}
	id := r.URL.Query().Get("id")
	var count int
	db.QueryRow("SELECT COUNT(*) FROM orders WHERE product_id=?", id).Scan(&count)
	if count > 0 {
		http.Error(w, "Produk ada di history!", 400)
		return
	}
	db.Exec("DELETE FROM products WHERE id=?", id)
	json.NewEncoder(w).Encode(map[string]string{"message": "Deleted"})
}

func handleOrder(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)

	// Tambahan: Log biar kita tahu kalau browser sudah ketuk pintu
	fmt.Println("🛎️ Ada Request ke /order dari Browser!")

	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusOK) // Jawab "OK Boleh" secara eksplisit
		return
	}

	var cart []CartItem
	if err := json.NewDecoder(r.Body).Decode(&cart); err != nil {
		fmt.Println("❌ Gagal baca JSON:", err) // Log error
		http.Error(w, "Data error", 400)
		return
	}

	tx, _ := db.Begin()
	defer tx.Rollback()

	for _, item := range cart {
		var stock int
		var price, capital float64
		err := tx.QueryRow("SELECT stock, price, capital_price FROM products WHERE id=?", item.ProductID).Scan(&stock, &price, &capital)

		if err != nil {
			fmt.Println("❌ Produk tidak ditemukan ID:", item.ProductID)
			http.Error(w, "Produk error", 400)
			return
		}
		if stock < item.Quantity {
			fmt.Println("❌ Stok Habis untuk ID:", item.ProductID)
			http.Error(w, "Stok habis", 400)
			return
		}

		tx.Exec("UPDATE products SET stock = stock - ? WHERE id = ?", item.Quantity, item.ProductID)
		tx.Exec("INSERT INTO orders (product_id, quantity, total_price, total_profit) VALUES (?, ?, ?, ?)", item.ProductID, item.Quantity, price*float64(item.Quantity), (price-capital)*float64(item.Quantity))
	}

	tx.Commit()
	fmt.Println("✅ Transaksi Sukses! Masuk Database.") // Log sukses
	json.NewEncoder(w).Encode(map[string]string{"message": "Sukses"})
}

// --- HELPER: UPLOAD KE CLOUDINARY ---
func uploadFile(r *http.Request, fieldName string) string {
	// 1. Ambil file dari form
	file, _, err := r.FormFile(fieldName)
	if err != nil {
		return "" // Gak ada file yang diupload
	}
	defer file.Close()

	// 2. Siapkan Koneksi ke Cloudinary
	cld, err := cloudinary.NewFromParams(CloudName, APIKey, APISecret)
	if err != nil {
		log.Println("❌ Gagal konek Cloudinary:", err)
		return ""
	}

	// 3. Upload File ke Awan
	ctx := context.Background()
	uploadResult, err := cld.Upload.Upload(ctx, file, uploader.UploadParams{
		Folder: "titanium_products", // Nama folder di Cloudinary
	})

	if err != nil {
		log.Println("❌ Gagal upload gambar:", err)
		return ""
	}

	// 4. Kembalikan URL Lengkap (https://res.cloudinary.com/...)
	return uploadResult.SecureURL
}

// --- FITUR BARU: EXPORT TO EXCEL ---
func handleExcelReport(w http.ResponseWriter, r *http.Request) {
	// 1. Cek Metode (Harus GET)
	if r.Method != http.MethodGet {
		http.Error(w, "Method not allowed", 405)
		return
	}

	// 2. Ambil Data Transaksi dari Database
	rows, err := db.Query(`
		SELECT o.order_date, p.sku, p.name, o.quantity, o.total_price, o.total_profit 
		FROM orders o 
		JOIN products p ON o.product_id = p.id 
		ORDER BY o.order_date DESC
	`)
	if err != nil {
		http.Error(w, "Gagal ambil data: "+err.Error(), 500)
		return
	}
	defer rows.Close()

	// 3. Buat File Excel Baru
	f := excelize.NewFile()
	sheet := "Laporan Penjualan"
	f.SetSheetName("Sheet1", sheet)

	// 4. Bikin Header (Judul Kolom)
	headers := []string{"Tanggal", "SKU", "Nama Produk", "Qty", "Total Omzet", "Profit"}
	for i, header := range headers {
		// Konversi angka ke huruf kolom (0->A, 1->B, dst)
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue(sheet, cell, header)
		// Style Header (Bold & Kuning dikit biar cakep)
		style, _ := f.NewStyle(&excelize.Style{
			Font: &excelize.Font{Bold: true},
			Fill: excelize.Fill{Type: "pattern", Color: []string{"#FFFF00"}, Pattern: 1},
		})
		f.SetCellStyle(sheet, cell, cell, style)
	}

	// 5. Isi Data Baris per Baris
	rowIdx := 2 // Mulai dari baris ke-2 (karena baris 1 itu Header)
	for rows.Next() {
		var date string
		var sku, name string
		var qty int
		var total, profit float64

		rows.Scan(&date, &sku, &name, &qty, &total, &profit)

		f.SetCellValue(sheet, fmt.Sprintf("A%d", rowIdx), date)
		f.SetCellValue(sheet, fmt.Sprintf("B%d", rowIdx), sku)
		f.SetCellValue(sheet, fmt.Sprintf("C%d", rowIdx), name)
		f.SetCellValue(sheet, fmt.Sprintf("D%d", rowIdx), qty)
		f.SetCellValue(sheet, fmt.Sprintf("E%d", rowIdx), total)
		f.SetCellValue(sheet, fmt.Sprintf("F%d", rowIdx), profit)

		rowIdx++
	}

	// 6. Set Header HTTP biar Browser tahu ini File Download
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", "attachment; filename=Laporan_Titanium.xlsx")

	// 7. Kirim File ke Browser
	if err := f.Write(w); err != nil {
		http.Error(w, "Gagal download", 500)
	}

	fmt.Println("📊 Laporan Excel Berhasil Didownload!")
}
