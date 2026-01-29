package main

import (
	"context"
	"database/sql"
	"encoding/json"
	"fmt"
	"log"
	"net/http"
	"net/url"
	"os"

	"github.com/cloudinary/cloudinary-go/v2"
	"github.com/cloudinary/cloudinary-go/v2/api/uploader"

	_ "github.com/go-sql-driver/mysql"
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
	Name      string  `json:"name"`
}

type User struct {
	ID       int    `json:"id"`
	Username string `json:"username"`
	Password string `json:"password"`
	Role     string `json:"role"`
}

type HistoryItem struct {
	ProductName string  `json:"product_name"`
	Quantity    int     `json:"quantity"`
	TotalPrice  float64 `json:"total_price"`
	TotalProfit float64 `json:"total_profit"`
	Date        string  `json:"date"`
}

type TransactionDetail struct {
	ID          int     `json:"id"`
	ProductName string  `json:"product_name"`
	Quantity    int     `json:"quantity"`
	TotalPrice  float64 `json:"total_price"`
	TotalProfit float64 `json:"total_profit"`
	OrderDate   string  `json:"order_date"`
}

type DashboardSummary struct {
	TodayRevenue      float64 `json:"today_revenue"`
	TodayProfit       float64 `json:"today_profit"`
	TodayTransactions int     `json:"today_transactions"`
	CriticalStock     int     `json:"critical_stock"`
}

var db *sql.DB

// --- KONFIGURASI CLOUDINARY ---
const (
	CloudName = "dmljjunng"
	APIKey    = "191438241642759"
	APISecret = "aSZhnn4p-s9l4hrr8zaN8KFg7VM"
)

// --- 🕵️‍♂️ KONFIGURASI SPY BOT (TELEGRAM) ---
// ⚠️ WAJIB DIISI ULANG SETELAH COPY PASTE!
const (
	TelegramBotToken = "8233988944:AAHvKrchQvLRntOlWs9dojwsGzIvOOnKXlU"
	TelegramChatID   = "6347137234"
)

func main() {
	var err error
	dsn := os.Getenv("DSN")
	if dsn == "" {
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
	http.HandleFunc("/order", handleOrder) // <- INI YANG TADI ERROR, SEKARANG SUDAH BENAR
	http.HandleFunc("/history", handleHistory)
	http.HandleFunc("/summary", handleSummary)
	http.HandleFunc("/transactions", handleTransactions)
	http.HandleFunc("/login", handleLogin)
	http.HandleFunc("/register", handleRegister)
	http.HandleFunc("/report/excel", handleExcelReport)

	os.MkdirAll("./uploads", os.ModePerm)
	fs := http.FileServer(http.Dir("./uploads"))
	http.Handle("/uploads/", http.StripPrefix("/uploads/", fs))

	// Kirim pesan test saat server nyala
	go sendTelegramToBoss("🚀 *SYSTEM ONLINE*\nServer Titanium Paint siap memata-matai penjualan!")

	fmt.Println("SERVER ON: http://localhost:8080")
	log.Fatal(http.ListenAndServe(":8080", nil))
}

func enableCors(w *http.ResponseWriter) {
	(*w).Header().Set("Access-Control-Allow-Origin", "*")
	(*w).Header().Set("Access-Control-Allow-Methods", "POST, GET, OPTIONS, PUT, DELETE")
	(*w).Header().Set("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Requested-With")
}

func sendTelegramToBoss(text string) {
	if TelegramBotToken == "GANTI_DENGAN_TOKEN_BOT_ANDA" {
		return
	}
	apiURL := fmt.Sprintf("https://api.telegram.org/bot%s/sendMessage", TelegramBotToken)
	data := url.Values{}
	data.Set("chat_id", TelegramChatID)
	data.Set("text", text)
	data.Set("parse_mode", "Markdown")
	http.PostForm(apiURL, data)
}

// --- PERBAIKAN: HAPUS TANDA BINTANG (*) DI SINI ---
func handleOrder(w http.ResponseWriter, r *http.Request) {
	enableCors(&w) // Pakai & di sini
	if r.Method == http.MethodOptions {
		w.WriteHeader(http.StatusOK)
		return
	}

	var cart []CartItem
	if err := json.NewDecoder(r.Body).Decode(&cart); err != nil {
		http.Error(w, "Data error", 400)
		return
	}

	tx, _ := db.Begin()
	defer tx.Rollback()

	var totalBelanja float64
	var reportItems string

	for _, item := range cart {
		var stock int
		var price, capital float64
		err := tx.QueryRow("SELECT stock, price, capital_price FROM products WHERE id=?", item.ProductID).Scan(&stock, &price, &capital)

		if err != nil || stock < item.Quantity {
			http.Error(w, "Stok habis/Error", 400)
			return
		}

		tx.Exec("UPDATE products SET stock = stock - ? WHERE id = ?", item.Quantity, item.ProductID)
		tx.Exec("INSERT INTO orders (product_id, quantity, total_price, total_profit) VALUES (?, ?, ?, ?)", item.ProductID, item.Quantity, price*float64(item.Quantity), (price-capital)*float64(item.Quantity))

		totalBelanja += price * float64(item.Quantity)
		reportItems += fmt.Sprintf("▪️ %s (x%d)\n", item.Name, item.Quantity)
	}

	tx.Commit()

	go func() {
		msg := fmt.Sprintf("💰 *ORDER MASUK!* 💰\n\n%s\n💵 *Total: Rp %.0f*\n🕒 Waktu: %s", reportItems, totalBelanja, "Barusan")
		sendTelegramToBoss(msg)
	}()

	json.NewEncoder(w).Encode(map[string]string{"message": "Sukses"})
}

// --- FUNGSI SISANYA TIDAK BERUBAH ---

func handleTransactions(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	w.Header().Set("Content-Type", "application/json")
	query := `SELECT o.id, p.name, o.quantity, o.total_price, o.total_profit, o.order_date FROM orders o JOIN products p ON o.product_id = p.id ORDER BY o.order_date DESC LIMIT 50`
	rows, err := db.Query(query)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	defer rows.Close()
	var transactions []TransactionDetail
	for rows.Next() {
		var t TransactionDetail
		if err := rows.Scan(&t.ID, &t.ProductName, &t.Quantity, &t.TotalPrice, &t.TotalProfit, &t.OrderDate); err != nil {
			continue
		}
		transactions = append(transactions, t)
	}
	json.NewEncoder(w).Encode(transactions)
}

func handleSummary(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method != http.MethodGet {
		return
	}
	var summary DashboardSummary
	err := db.QueryRow(`SELECT COALESCE(SUM(total_price), 0), COALESCE(SUM(total_profit), 0), COUNT(*) FROM orders WHERE DATE(order_date) = CURRENT_DATE()`).Scan(&summary.TodayRevenue, &summary.TodayProfit, &summary.TodayTransactions)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	err = db.QueryRow("SELECT COUNT(*) FROM products WHERE stock < 5").Scan(&summary.CriticalStock)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	json.NewEncoder(w).Encode(summary)
}

func handleLogin(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	if r.Method == http.MethodOptions {
		return
	}
	var input User
	json.NewDecoder(r.Body).Decode(&input)
	var role string
	err := db.QueryRow("SELECT role FROM users WHERE username=? AND password=?", input.Username, input.Password).Scan(&role)
	if err == nil {
		json.NewEncoder(w).Encode(map[string]string{"role": role, "message": "Login Sukses"})
	} else {
		http.Error(w, "Username/Password Salah", 401)
	}
}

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
	if newUser.Username == "" || newUser.Password == "" || newUser.Role == "" {
		http.Error(w, "Data tidak lengkap", 400)
		return
	}
	_, err := db.Exec("INSERT INTO users (username, password, role) VALUES (?, ?, ?)", newUser.Username, newUser.Password, newUser.Role)
	if err != nil {
		http.Error(w, "Gagal", 500)
		return
	}
	json.NewEncoder(w).Encode(map[string]string{"message": "User Created"})
}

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
	w.Header().Set("Content-Type", "application/json")
	startDate := r.URL.Query().Get("start")
	endDate := r.URL.Query().Get("end")
	query := `SELECT p.name, SUM(o.quantity), SUM(o.total_price), SUM(o.total_profit), DATE(o.order_date) as date FROM orders o JOIN products p ON o.product_id = p.id`
	var args []interface{}
	if startDate != "" && endDate != "" {
		query += " WHERE DATE(o.order_date) BETWEEN ? AND ?"
		args = append(args, startDate, endDate)
	}
	query += " GROUP BY DATE(o.order_date), p.name ORDER BY date DESC"
	rows, err := db.Query(query, args...)
	if err != nil {
		http.Error(w, err.Error(), 500)
		return
	}
	defer rows.Close()
	var histories []HistoryItem
	for rows.Next() {
		var h HistoryItem
		if err := rows.Scan(&h.ProductName, &h.Quantity, &h.TotalPrice, &h.TotalProfit, &h.Date); err != nil {
			continue
		}
		histories = append(histories, h)
	}
	json.NewEncoder(w).Encode(histories)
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

func uploadFile(r *http.Request, fieldName string) string {
	file, _, err := r.FormFile(fieldName)
	if err != nil {
		return ""
	}
	defer file.Close()
	cld, _ := cloudinary.NewFromParams(CloudName, APIKey, APISecret)
	ctx := context.Background()
	uploadResult, err := cld.Upload.Upload(ctx, file, uploader.UploadParams{Folder: "titanium_products"})
	if err != nil {
		return ""
	}
	return uploadResult.SecureURL
}

func handleExcelReport(w http.ResponseWriter, r *http.Request) {
	enableCors(&w)
	f := excelize.NewFile()
	sheet := "Laporan Penjualan"
	f.SetSheetName("Sheet1", sheet)
	style, _ := f.NewStyle(&excelize.Style{
		Fill:      excelize.Fill{Type: "pattern", Color: []string{"#FFFF00"}, Pattern: 1},
		Font:      &excelize.Font{Bold: true},
		Alignment: &excelize.Alignment{Horizontal: "center"},
	})
	headers := []string{"Tanggal", "Nama Produk", "Qty Terjual", "Total Omzet", "Total Profit"}
	for i, h := range headers {
		cell, _ := excelize.CoordinatesToCellName(i+1, 1)
		f.SetCellValue(sheet, cell, h)
		f.SetCellStyle(sheet, cell, cell, style)
	}

	startDate := r.URL.Query().Get("start")
	endDate := r.URL.Query().Get("end")
	query := `SELECT DATE(o.order_date), p.name, SUM(o.quantity), SUM(o.total_price), SUM(o.total_profit) FROM orders o JOIN products p ON o.product_id = p.id`
	var args []interface{}
	if startDate != "" && endDate != "" {
		query += " WHERE DATE(o.order_date) BETWEEN ? AND ?"
		args = append(args, startDate, endDate)
	}
	query += " GROUP BY DATE(o.order_date), p.name, o.id ORDER BY DATE(o.order_date) DESC"

	rows, _ := db.Query(query, args...)
	defer rows.Close()
	rowIdx := 2
	for rows.Next() {
		var date, name string
		var qty int
		var omzet, profit float64
		rows.Scan(&date, &name, &qty, &omzet, &profit)
		f.SetCellValue(sheet, fmt.Sprintf("A%d", rowIdx), date)
		f.SetCellValue(sheet, fmt.Sprintf("B%d", rowIdx), name)
		f.SetCellValue(sheet, fmt.Sprintf("C%d", rowIdx), qty)
		f.SetCellValue(sheet, fmt.Sprintf("D%d", rowIdx), omzet)
		f.SetCellValue(sheet, fmt.Sprintf("E%d", rowIdx), profit)
		rowIdx++
	}
	w.Header().Set("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")
	w.Header().Set("Content-Disposition", "attachment; filename=Laporan_Titanium.xlsx")
	f.WriteTo(w)
}
