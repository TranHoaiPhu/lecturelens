# Bài giảng 1. Độ phức tạp thuật toán và các thuật toán sắp xếp

Môn học: Cấu trúc dữ liệu và giải thuật. Tài liệu mẫu do nhóm LectureLens biên soạn cho mục đích minh họa.

## 1.1 Thuật toán và tiêu chí đánh giá

Thuật toán là một dãy hữu hạn các bước được mô tả rõ ràng, nhận dữ liệu vào và sinh ra kết quả sau một số bước hữu hạn. Một thuật toán tốt cần đúng đắn, dừng sau hữu hạn bước và sử dụng tài nguyên hợp lý.

Khi so sánh hai thuật toán cùng giải một bài toán, ta quan tâm chủ yếu đến hai loại tài nguyên: thời gian chạy và bộ nhớ sử dụng. Thời gian chạy phụ thuộc vào máy tính cụ thể, vì vậy ta đánh giá bằng số phép toán cơ bản theo kích thước đầu vào n thay vì đo bằng giây.

## 1.2 Ký hiệu O lớn

Ký hiệu O lớn mô tả cận trên của tốc độ tăng của hàm chi phí khi n đủ lớn. Ta nói f(n) = O(g(n)) nếu tồn tại hằng số c > 0 và n0 sao cho f(n) ≤ c·g(n) với mọi n ≥ n0.

Các lớp độ phức tạp thường gặp, xếp theo thứ tự tăng dần: O(1) hằng số, O(log n) logarit, O(n) tuyến tính, O(n log n), O(n²) bình phương và O(2ⁿ) hàm mũ. Khi tính độ phức tạp, ta bỏ qua hằng số nhân và các số hạng bậc thấp, ví dụ 3n² + 5n + 7 = O(n²).

Ký hiệu Omega lớn mô tả cận dưới, còn ký hiệu Theta lớn mô tả đồng thời cả cận trên và cận dưới. Trong thực tế, ta thường phân tích ba trường hợp: tốt nhất, trung bình và xấu nhất.

## 1.3 Sắp xếp chọn và sắp xếp chèn

Sắp xếp chọn (selection sort) ở mỗi bước tìm phần tử nhỏ nhất trong đoạn chưa sắp xếp rồi đổi chỗ nó về đầu đoạn. Sắp xếp chọn luôn thực hiện khoảng n²/2 phép so sánh nên có độ phức tạp O(n²) trong mọi trường hợp, nhưng chỉ cần tối đa n − 1 phép đổi chỗ.

Sắp xếp chèn (insertion sort) duyệt từ trái sang phải và chèn từng phần tử vào đúng vị trí trong phần đã sắp xếp phía trước. Sắp xếp chèn có độ phức tạp O(n²) trong trường hợp xấu nhất, nhưng chỉ O(n) khi mảng gần như đã có thứ tự. Đây là thuật toán ổn định, nghĩa là các phần tử bằng nhau giữ nguyên thứ tự tương đối ban đầu.

## 1.4 Sắp xếp trộn

Sắp xếp trộn (merge sort) áp dụng chiến lược chia để trị: chia mảng thành hai nửa, sắp xếp đệ quy từng nửa rồi trộn hai nửa đã có thứ tự. Thao tác trộn hai dãy có tổng độ dài n tốn O(n) thời gian.

Công thức truy hồi của sắp xếp trộn là T(n) = 2T(n/2) + O(n), cho lời giải T(n) = O(n log n) trong mọi trường hợp. Nhược điểm của sắp xếp trộn trên mảng là cần thêm O(n) bộ nhớ phụ cho bước trộn. Sắp xếp trộn là thuật toán ổn định.

## 1.5 Sắp xếp nhanh

Sắp xếp nhanh (quicksort) chọn một phần tử làm chốt (pivot), phân hoạch mảng sao cho các phần tử nhỏ hơn chốt nằm bên trái và các phần tử lớn hơn chốt nằm bên phải, sau đó sắp xếp đệ quy hai phần.

Độ phức tạp trung bình của sắp xếp nhanh là O(n log n). Trường hợp xấu nhất là O(n²), xảy ra khi chốt luôn là phần tử nhỏ nhất hoặc lớn nhất, chẳng hạn chọn phần tử đầu tiên làm chốt trên một mảng đã sắp xếp. Để giảm nguy cơ này, ta có thể chọn chốt ngẫu nhiên hoặc chọn trung vị của ba phần tử.

Sắp xếp nhanh không ổn định nhưng sắp xếp tại chỗ, chỉ cần O(log n) bộ nhớ cho ngăn xếp đệ quy trong trường hợp trung bình.

## 1.6 Sắp xếp vun đống

Sắp xếp vun đống (heap sort) xây dựng một đống cực đại từ mảng trong O(n), sau đó lặp lại việc đổi phần tử gốc với phần tử cuối và vun lại đống. Sắp xếp vun đống có độ phức tạp O(n log n) trong mọi trường hợp và sắp xếp tại chỗ, nhưng không ổn định.

Mọi thuật toán sắp xếp dựa trên phép so sánh đều cần ít nhất Omega(n log n) phép so sánh trong trường hợp xấu nhất.
