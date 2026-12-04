# Bài giảng 3. Cây nhị phân tìm kiếm và bảng băm

Môn học: Cấu trúc dữ liệu và giải thuật. Tài liệu mẫu do nhóm LectureLens biên soạn cho mục đích minh họa.

## 3.1 Cây nhị phân

Cây nhị phân là cây mà mỗi nút có tối đa hai nút con, gọi là con trái và con phải. Chiều cao của cây là số cạnh trên đường đi dài nhất từ gốc đến một nút lá.

Có ba cách duyệt cây theo chiều sâu: duyệt tiền thứ tự (NLR) thăm nút gốc trước rồi đến cây con trái và cây con phải; duyệt trung thứ tự (LNR) thăm cây con trái, nút gốc rồi cây con phải; duyệt hậu thứ tự (LRN) thăm hai cây con trước rồi mới thăm nút gốc.

## 3.2 Cây nhị phân tìm kiếm

Cây nhị phân tìm kiếm (BST) là cây nhị phân thỏa mãn: mọi khóa trong cây con trái nhỏ hơn khóa của nút, và mọi khóa trong cây con phải lớn hơn khóa của nút. Duyệt trung thứ tự một cây nhị phân tìm kiếm cho dãy khóa tăng dần.

Các thao tác tìm kiếm, thêm và xóa trên cây nhị phân tìm kiếm tốn O(h), với h là chiều cao của cây. Nếu cây cân bằng thì h = O(log n), nhưng nếu thêm các khóa theo thứ tự tăng dần thì cây suy biến thành danh sách và h = O(n).

Khi xóa một nút có hai con, ta thay khóa của nút đó bằng khóa nhỏ nhất của cây con phải (phần tử thế mạng) hoặc khóa lớn nhất của cây con trái, rồi xóa nút thế mạng.

## 3.3 Cây AVL

Cây AVL là cây nhị phân tìm kiếm tự cân bằng, trong đó chiều cao hai cây con của mọi nút chênh lệch nhau không quá 1. Sau mỗi thao tác thêm hoặc xóa, cây AVL dùng các phép quay đơn và quay kép để khôi phục tính cân bằng. Nhờ đó chiều cao luôn là O(log n) và các thao tác đều tốn O(log n).

## 3.4 Bảng băm

Bảng băm là cấu trúc lưu cặp khóa và giá trị, dùng hàm băm để ánh xạ khóa thành chỉ số trong một mảng. Trong trường hợp trung bình, tìm kiếm, thêm và xóa trên bảng băm đều tốn O(1).

Đụng độ xảy ra khi hai khóa khác nhau có cùng giá trị băm. Phương pháp nối kết (chaining) giải quyết đụng độ bằng cách lưu các phần tử cùng chỉ số trong một danh sách liên kết. Phương pháp địa chỉ mở (open addressing) tìm ô trống khác trong bảng, ví dụ dò tuyến tính hoặc dò bậc hai.

Hệ số tải là tỉ số giữa số phần tử và kích thước bảng. Khi hệ số tải vượt ngưỡng, thường là 0,75, ta tăng kích thước bảng và băm lại toàn bộ phần tử. Trong trường hợp xấu nhất, khi mọi khóa đụng độ, các thao tác trên bảng băm tốn O(n).
