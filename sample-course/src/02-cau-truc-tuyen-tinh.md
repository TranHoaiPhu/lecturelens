# Bài giảng 2. Danh sách liên kết, ngăn xếp và hàng đợi

Môn học: Cấu trúc dữ liệu và giải thuật. Tài liệu mẫu do nhóm LectureLens biên soạn cho mục đích minh họa.

## 2.1 Mảng và danh sách liên kết

Mảng lưu các phần tử liên tiếp trong bộ nhớ nên truy cập phần tử thứ i mất O(1). Tuy nhiên, chèn hoặc xóa ở giữa mảng phải dời các phần tử phía sau nên tốn O(n).

Danh sách liên kết đơn là cấu trúc gồm các nút, mỗi nút chứa dữ liệu và một con trỏ trỏ đến nút kế tiếp. Nút cuối cùng có con trỏ bằng NULL. Danh sách liên kết cho phép chèn hoặc xóa sau một nút đã biết trong O(1), nhưng truy cập phần tử thứ i phải duyệt từ đầu nên tốn O(n).

Danh sách liên kết đôi là danh sách mà mỗi nút có thêm con trỏ trỏ đến nút đứng trước. Nhờ đó ta có thể duyệt theo cả hai chiều và xóa một nút đã biết trong O(1), đổi lại tốn thêm bộ nhớ cho con trỏ thứ hai.

## 2.2 Ngăn xếp

Ngăn xếp (stack) là cấu trúc dữ liệu hoạt động theo nguyên tắc LIFO, vào sau ra trước. Hai thao tác chính là push để thêm phần tử vào đỉnh và pop để lấy phần tử ở đỉnh ra, cả hai đều tốn O(1).

Ngăn xếp được dùng để quản lý lời gọi hàm đệ quy, kiểm tra dấu ngoặc cân bằng, khử đệ quy và tính giá trị biểu thức hậu tố. Ngăn xếp có thể cài đặt bằng mảng hoặc bằng danh sách liên kết đơn với thao tác thêm và xóa ở đầu danh sách.

## 2.3 Hàng đợi

Hàng đợi (queue) là cấu trúc dữ liệu hoạt động theo nguyên tắc FIFO, vào trước ra trước. Thao tác enqueue thêm phần tử vào cuối hàng đợi, còn dequeue lấy phần tử ở đầu hàng đợi ra.

Khi cài đặt hàng đợi bằng mảng, ta thường dùng mảng vòng để tận dụng lại các ô đã giải phóng ở đầu mảng. Hàng đợi được dùng trong duyệt đồ thị theo chiều rộng (BFS), lập lịch tiến trình và bộ đệm dữ liệu.

Hàng đợi ưu tiên là hàng đợi mà phần tử có độ ưu tiên cao nhất luôn được lấy ra trước. Hàng đợi ưu tiên thường được cài đặt bằng đống nhị phân, cho phép thêm và lấy phần tử trong O(log n).

## 2.4 So sánh lựa chọn cấu trúc

Nếu bài toán cần truy cập ngẫu nhiên theo chỉ số, mảng là lựa chọn phù hợp. Nếu bài toán thường xuyên chèn và xóa ở hai đầu hoặc tại vị trí đã biết, danh sách liên kết hiệu quả hơn. Hàng đợi hai đầu (deque) cho phép thêm và xóa ở cả hai đầu trong O(1).
