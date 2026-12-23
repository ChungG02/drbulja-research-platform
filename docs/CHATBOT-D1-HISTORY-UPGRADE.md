# DrBulja — Nâng cấp lưu lịch sử chatbot vào D1

## Phạm vi

- Giữ nguyên `wrangler.jsonc`, Worker `drbulja`, D1 binding `DB`, D1 ID, R2, KV, Vectorize, AI, Turnstile, cron, RAG, model và seed. Không tạo lại tài nguyên, không reseed, không xóa bảng cũ.
- Từ khi deploy, các câu hỏi được public API chấp nhận sau kiểm tra origin, rate limit, Turnstile sẽ được lưu ngay trước khi gọi RAG. Câu trả lời thực tế từ server được lưu sau khi sinh xong, bao gồm trường hợp structured count, fallback và không có nguồn. Lỗi upstream được ghi trạng thái `error`; request bị chặn trước xác minh không được lưu.
- D1 có hai bảng: `chatbot_conversations` (ID UUID v4 ẩn danh + locale, thời gian tạo/cập nhật) và `chatbot_conversation_turns` (mỗi lượt hỏi–đáp, câu hỏi, câu trả lời, metadata nguồn, model, trạng thái, thời gian). Các nguồn trích dẫn chỉ lưu ID, title, heading, URL, collection; không lưu retrieved excerpts, token xác minh, IP hay provider prompt.
- LocalStorage vẫn giữ cơ chế hiển thị lịch sử 24 tin nhắn và context 6 tin nhắn như bản gốc, thêm UUID hội thoại. Reload cùng locale giữ ID. New Chat tạo ID mới và xóa hiển thị cục bộ, không xóa D1. Các hội thoại trước deploy không được nhập ngược từ trình duyệt. Không có API công khai đọc lịch sử D1, không thêm admin dashboard, không dùng D1 history làm RAG memory và không đồng bộ thiết bị.
- ID do browser tạo chỉ dùng để gom nhóm ẩn danh, không phải chứng thực danh tính. Client cũ thiếu ID vẫn được hỗ trợ, mỗi request tạo ID riêng. Không thu thập tên/tài khoản/IP riêng, nhưng nội dung người dùng nhập có thể chứa dữ liệu cá nhân. Đã thêm thông báo lưu trên server và cảnh báo không gửi thông tin bí mật trong mọi bản dịch chatbot.
- Fail-open: nếu ghi D1 thất bại, chatbot vẫn trả lời, `historyStored: false` trong API response và Worker logs có thông báo `[chatbot history]`. Nếu câu hỏi đã lưu nhưng hoàn tất lỗi ghi hoặc Worker bị dừng, lượt đó có thể còn `pending`. Không có retry tự động, không bảo đảm ghi mọi request khi D1 không hoạt động. Không tự động xóa theo thời gian; quản trị viên cần xác định thời hạn lưu, quyền truy cập, thông báo quyền riêng tư và quy trình xóa trước khi bật production. Không chia sẻ/export transcript công khai.

## Cập nhật Worker đang chạy

1. Sao lưu source hiện tại hoặc commit Git. Kiểm tra D1 Time Travel/backup hiện tại trên Cloudflare dashboard. Không xóa database.
2. Cách nhanh nhất: giải nén gói patch vào thư mục project hiện tại và ghi đè các file tương ứng. Giữ `node_modules`, `.dev.vars`, `.env`, Git và cấu hình máy cá nhân. Nếu dùng ZIP source đầy đủ ở thư mục mới, giữ/copy các cấu hình cục bộ cần thiết và cài dependency bằng `pnpm install --frozen-lockfile`. Không có dependency mới.
3. Xác nhận `wrangler.jsonc` đang trỏ tới Worker `drbulja` và database `drbulja` ID `5602d634-a303-4759-90f4-4952be0152b3`. Nếu file production hiện tại khác file trong ZIP, giữ cấu hình production và kiểm tra tên database trong script migrate trước khi chạy. Dùng tài khoản Cloudflare đã deploy trước đó (`pnpm exec wrangler whoami` nếu cần).
4. Chạy `pnpm run verify:chatbot:conversations` (kiểm thử độc lập, không ghi production; Node.js 22.12+). Khuyến nghị `pnpm typecheck` trước deploy.
5. Chạy `pnpm run deploy` (script deploy; có thể dùng `pnpm deploy` nếu pnpm của bạn đang phân giải đúng script đó). Trình tự: build Astro → thực thi duy nhất migration `0005_chatbot_conversations.sql` trên D1 remote → `wrangler deploy` cập nhật Worker hiện tại. Nếu build hoặc migration lỗi, chuỗi `&&` dừng, không chạy bước deploy tiếp theo. Migration sử dụng `CREATE TABLE/INDEX IF NOT EXISTS`, chạy lại không xóa dữ liệu. `--yes` chỉ dùng cho lệnh thực thi SQL mới đã được kiểm thử, không có lệnh DROP hay DELETE.
6. Không chạy `emdash seed`, không chạy `wrangler d1 create`, không chạy toàn bộ `wrangler d1 migrations apply` để tránh replay các migration chatbot cũ có thể đã áp dụng thủ công. Không thay đổi secret trên Worker.

Nếu cần chạy migration riêng (không bắt buộc, vì deploy script đã làm):

```bash
pnpm run chatbot:migrate:conversations
```

## Kiểm tra sau deploy

Mở `https://drbulja.chungg02.workers.dev/`, mở chatbot, hoàn tất Turnstile, gửi 2 câu hỏi, reload trang, gửi tiếp 1 câu. Bấm New Chat, gửi 1 câu mới. Kiểm tra Network → `ask` → Response có `historyStored: true`.

Cloudflare dashboard → Storage & databases → D1 → drbulja → Console. Chạy:

```sql
SELECT id, locale, created_at, updated_at
FROM chatbot_conversations
ORDER BY updated_at DESC LIMIT 20;
```

```sql
SELECT conversation_id, locale, question, answer, model, status,
       sources_json, created_at, completed_at
FROM chatbot_conversation_turns
ORDER BY created_at DESC LIMIT 20;
```

```sql
SELECT conversation_id, locale, COUNT(*) AS turns
FROM chatbot_conversation_turns
GROUP BY conversation_id, locale
ORDER BY MAX(created_at) DESC LIMIT 20;
```

Kỳ vọng: 3 lượt ở ID đầu, 1 lượt ở ID mới (nếu không có request lỗi/khác trong lúc test); câu hỏi và câu trả lời đúng nội dung thực tế, status `answered` khi API trả 200, nguồn JSON hợp lệ. Kiểm tra ở locale khác nếu cần. Lỗi ghi xem `pnpm exec wrangler tail drbulja` hoặc Workers Logs. Không có lịch sử nào được public qua API mới.

## Rollback

Nếu bản cập nhật lỗi, khôi phục source cũ hoặc rollback phiên bản Worker trước trong Cloudflare dashboard. Hai bảng mới có thể giữ nguyên; code cũ không sử dụng chúng. Không reset D1. Nếu migration thành công nhưng deploy thất bại, sửa lỗi rồi chạy deploy lại; các bảng đã tạo vẫn giữ nguyên.

## Kiểm thử tại môi trường bàn giao

- PASS: `node --experimental-strip-types --experimental-sqlite scripts/verify-chatbot-conversations.mjs` với SQLite thật trong bộ nhớ và adapter mô phỏng D1 batch; kiểm tra lưu nội dung đa ngôn ngữ, nguồn, lỗi, fallback, ID, locale, migration lặp lại, dữ liệu cũ và tích hợp source.
- PASS: TypeScript isolated check của module `conversations.ts` với runtime types D1 từ source gốc (không phải full project typecheck).
- BLOCKED: không có pnpm/node_modules, Corepack không tải được pnpm từ npm registry; chưa chạy full Astro build/typecheck hay deploy production. `verify-chatbot.mjs` bản gốc cũng thiếu `benchmarks/drbulja-chatbot-30-questions.json` trong ZIP đầu vào; không tự tạo benchmark giả.
- Không thực hiện thao tác lên Cloudflare production trong môi trường bàn giao.
