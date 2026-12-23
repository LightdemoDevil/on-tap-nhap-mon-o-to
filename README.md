# Web Ôn tập Nhập môn Ô tô (300 câu hỏi)

Web ôn tập trắc nghiệm tĩnh (HTML/CSS/JS), trích xuất đầy đủ **300 câu hỏi** và **43 hình ảnh gốc** từ file `ngan-hang-nhap-mon-o-to-TONG-HOP.docx`, tối ưu giao diện điện thoại cho **GitHub Pages**.

## Tính năng chính
- **Ôn tập theo phần:** Toàn bộ 300 câu, Phần I (Dễ: 120 câu), Phần II (Trung bình: 120 câu), Phần III (Khó: 60 câu) và mục tự động gom **Câu làm sai**.
- **Thi thử ngẫu nhiên:** 30 câu / 20 phút, đếm ngược, đánh dấu câu hỏi, lưới chọn câu nhanh, chấm điểm Đạt/Chưa đạt (≥ 24/30) với vòng tròn phần trăm và bộ lọc Tất cả / Đúng / Sai / Chưa làm.
- **Xáo trộn câu hỏi & đáp án:** Bật/tắt trực tiếp trên trang chủ. Tự động giữ cố định các đáp án kiểu *"Cả 3 ý trên"*, *"Tất cả đều đúng"* ở cuối để không làm sai logic câu hỏi.
- **Giữ nguyên bố cục hình ảnh:** Hiển thị đúng tỉ lệ gốc, nhấn vào ảnh để phóng to.
- **Lưu tiến độ tự động:** Dùng `localStorage` trên trình duyệt, không cần backend hay VPS.

## Cách đưa lên GitHub Pages (miễn phí)
1. Giải nén file `.zip`, tạo một repository mới trên GitHub (chọn **Public**), ví dụ: `on-tap-o-to`.
2. Đưa toàn bộ các file (`index.html`, `style.css`, `app.js`, `questions.js`, thư mục `images/`) vào thư mục gốc của repository:
   - Cách nhanh trên web: chọn **Add file → Upload files**, kéo thả toàn bộ file và thư mục `images/` rồi bấm **Commit changes**.
   - Hoặc dùng Git:
     ```bash
     git init
     git add .
     git commit -m "Deploy web on tap nhap mon o to"
     git branch -M main
     git remote add origin https://github.com/<tai-khoan>/<ten-repo>.git
     git push -u origin main
     ```
3. Vào **Settings → Pages** → mục **Build and deployment** chọn:
   - **Source:** `Deploy from a branch`
   - **Branch:** `main` / `/ (root)` → bấm **Save**.
4. Đợi khoảng 1–2 phút, GitHub Pages sẽ cấp link công khai dạng:
   `https://<tai-khoan>.github.io/<ten-repo>/`
