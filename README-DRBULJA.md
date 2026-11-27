# Dr Bulja — Astro + EmDash

Client từ source được cung cấp ngày 04/11/2026. Ngôn ngữ gốc duy nhất: **English (`en`)**.

## Chuẩn hóa permalink theo WordPress (06/11/2026)

Source này đã ánh xạ **125 permalink nguyên gốc** từ XML WordPress: 105 Posts,
7 Products, 12 Services và 1 Page (Terms & Conditions). Home và About là hai
Page cấu trúc riêng không có permalink tương ứng trong WXR nên vẫn giữ route
hiện tại.

Ví dụ:

| Trước (EmDash) | Sau (permalink WordPress) |
|---|---|
| `/posts/characterisation-and-application-of-nematic-liquid-crystals-in-microwave-devices/` | `/characterisation-and-application-of-nematic-liquid-crystals-in-microwave-devices-1643/` |
| `/products/3-6-ghz-filter-mixed-ceramic-conductor/` | `/3-6-ghz-filter-mixed-ceramic-conductor-673/` |
| `/pages/terms-conditions/` | `/terms-conditions/` |
| `/services/monopole-antenna-design` | `/services/monopole-antenna-design/` |

- `src/site/config/wordpress-permalinks.json`: ánh xạ chính xác theo `item.link`
  trong XML, không suy đoán hậu tố ID.
- `src/site/config/wordpress-permalinks.ts`: tra cứu thuần, dùng chung cho Worker
  và chính sách URL (`src/site/config/url-policy.ts`).
- `src/pages/[slug].astro`: root permalink render lại bằng đúng route EmDash,
  giữ khả năng xem/sửa nội dung và trạng thái hiện hữu.
- `src/worker.ts`: xử lý redirect 301 các đường dẫn cũ và internal rewrite cho
  permalink mới, kể cả khi D1 hiện tại vẫn có redirect import từ seed cũ.
- Các route chi tiết, RSS và sitemap dùng URL chuẩn; `sitemap.xml` do website
  định nghĩa để thay thế sitemap mặc định của EmDash vốn sử dụng `/posts/{slug}`.

**Vì sao `seed.redirects` không chứa 113 redirect mới?** Bên trong Astro vẫn
rewrite sang `/posts/{slug}`/`/products/{slug}` để tái sử dụng renderer. Nếu
đồng thời cấu hình redirect của EmDash theo chiều `/posts` -> WordPress, request
nội bộ sẽ bị redirect ngược thành vòng lặp. Redirect công khai đã được thực
hiện tại Worker và ở chính các Astro detail routes. Những redirect lỗi theo
chiều WordPress -> `/posts` đã được bỏ khỏi seed cho lần bootstrap mới.

Kiểm thử source không cần database:

```bash
pnpm verify:wordpress-urls
pnpm seed:validate
pnpm typecheck
pnpm build
```

Nếu XML thay đổi, có thể tái sinh mapping trong thư mục dự án:

```bash
python3 scripts/sync-wordpress-permalinks.py wordpress.xml
```

XML gốc không được đóng gói trong source ZIP; giữ bản sao XML bạn đã cung cấp.
Trước khi deploy, xác nhận binding `DB`, `MEDIA`, `LOADER` và domain Worker
đúng môi trường. Sau đó chạy `pnpm deploy` theo quy trình hiện tại. Việc deploy
source **không tự đồng bộ `seed.json` vào D1 đang chạy**, không sửa bài viết hay
reset database. Kiểm thử HTTP trên domain đã deploy: URL mới 200; URL cũ 301;
sitemap chứa đường dẫn WordPress; canonical trùng URL mới. Không nên xóa dữ
liệu D1 để áp dụng bản cập nhật URL này.

## Cài và chạy local

Môi trường kiểm chứng: Node.js 24.22.1, pnpm 11.25.0. Manifest gốc khai báo pnpm 11.9.0; lockfile được giữ, chỉ bổ sung dependency sanitizer đã có sẵn trong cây EmDash.

Mở terminal trong thư mục chứa `package.json`:

```bash
pnpm install --frozen-lockfile
pnpm exec emdash secrets generate --write .env
pnpm seed:validate
pnpm dev
```

Không ghi key vừa tạo vào source. Lệnh tạo key không thay thế giá trị có sẵn.

Mở URL local mà Astro in ra, thông thường `http://localhost:4321`.

### Nhập nội dung cho database mới

Lần đầu, chỉ mở frontend sẽ tạo schema; chưa chắc đã nhập nội dung. Trong môi trường phát triển, mở:

```text
http://localhost:4321/_emdash/api/setup/dev-bypass?redirect=/_emdash/admin
```

Luồng dev chính thức của phiên bản EmDash đi kèm sẽ nhập seed, tạo tài khoản thử nghiệm và chuyển đến Admin. Với seed nhiều ảnh, đợi import hoàn tất rồi tải lại Home; không bấm lại liên tục. Endpoint này chỉ có trong development. Môi trường thật dùng luồng setup Admin bình thường, chọn nhập nội dung.

Kiểm tra Admin có 3 Pages, 105 Posts, 7 Products, 12 Services; menu có About và Terms & Conditions sau khi nội dung đã nhập xong. Taxonomy giữ tên Categories, Types, Tags, Lines. Các bản ghi seed đều Published.

Nếu đang có database riêng từ một lần chạy trước, dữ liệu cũ có thể che thay đổi seed. Hãy dùng thư mục giải nén mới để kiểm tra sạch, giữ bản sao dữ liệu cũ trước khi reset. ZIP bàn giao không chứa database, user session hoặc trạng thái `.wrangler`.

## Media

- `seed/seed.json` giữ nguyên toàn bộ content, `$media` Google Drive, SEO và
  taxonomy; chỉ dọn các redirect không còn tương thích với permalink mới.
- `public/source-media/` chứa đủ 425 ảnh nguồn tham chiếu trong seed: 424 ảnh trích từ R2 có trong ZIP đầu vào; 1 ảnh bổ sung từ URL ảnh xác minh trên bài gốc.
- Nếu import ảnh Drive thất bại, lớp query có fallback đúng theo filename và block key nguồn. Media đang có trong CMS luôn được ưu tiên.
- Fallback chỉ áp dụng bản ghi vừa được seed (khoảng chênh `updatedAt` và `createdAt` không quá 1 giây). Khi biên tập bản ghi về sau, chọn ảnh trong EmDash Media; source fallback không tự thay thế lựa chọn biên tập mới.
- Ảnh dự phòng là asset frontend, **không đồng nghĩa đã được upload đủ vào EmDash Media/R2**. Việc quản lý/chỉnh ảnh lâu dài nên dùng Media của CMS.
- Không xóa `public/source-media` hoặc `source-media-manifest.json` nếu đang dựa vào fallback này.

## Kiểm tra

```bash
pnpm verify:architecture:strict
pnpm verify:structure
pnpm verify:inventory
pnpm seed:validate
pnpm typecheck
pnpm build
pnpm verify:wordpress-urls
```

Khi local đã nhập đủ seed và vẫn đang chạy:

```bash
node scripts/verify-drbulja-runtime.mjs
```

Script riêng đọc seed để kiểm tra các URL nội dung/taxonomy, Home có 4 publications, 3 products, 3 workshops, footer và form liên hệ, các trường hợp 404, sitemap/robots/RSS và MathML. Mặc định kiểm tra `http://localhost:4321`. Kết quả được ghi vào `drbulja-runtime-results.json`.

Không dùng script smoke với fixture mẫu tiếng Việt của Platform để đánh giá dữ liệu Dr Bulja; fixture đó thuộc bộ mẫu Platform.

## Vị trí chỉnh giao diện

| Nhu cầu | File / vùng |
|---|---|
| Màu, typography, spacing, responsive | `src/styles/theme.css`, `src/styles/home.css` |
| Header / Footer | `src/site/shell/` |
| Home | `src/site/compositions/HomePage.astro`, `src/pages/index.astro` |
| Archive | `ResearchArchive.astro`, `EntryRow.astro` |
| Nội dung chi tiết / About | `ResearchDetail.astro`, route trong `src/pages/` |
| Services overview và tab | `ServicesReference.astro`, `src/site/config/services.ts` |
| Công thức | `ScientificHtml.astro` — sanitizer cho MathML ở frontend |
| Media dự phòng | `src/queries/source-media/`, `source-media-manifest.json` |
| Slug / URL / collection map | `src/site/config/url-policy.ts`, `src/site/config/wordpress-permalinks.json` |

Home có hero 60/40, metrics từ thư viện, 3 focus cards, 4 publications, 3 products và 3 workshops. Nội dung lấy từ CMS. Header sticky có Home đầu, About cuối; contact/footer áp dụng toàn site. Nội dung chính About được giữ nguyên.

## Cloudflare và bàn giao

Chưa deploy trong nhiệm vụ này. `wrangler.jsonc`, bindings DB/MEDIA/LOADER và Worker entry giữ nguyên source đầu vào. Trước khi deploy lên tài khoản của bạn, cấu hình tài nguyên của môi trường đích và `EMDASH_SITE_URL` đúng URL thực tế; giá trị trong source vẫn là URL Platform gốc. Không sử dụng tài khoản dev cho production.
