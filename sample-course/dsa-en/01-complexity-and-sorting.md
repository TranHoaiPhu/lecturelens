# Lecture 1. Algorithm complexity and sorting algorithms

Course: Data Structures and Algorithms. Sample material written by the LectureLens team for demonstration purposes.

## 1.1 Algorithms and how to evaluate them

An algorithm is a finite sequence of well-defined steps that takes input and produces output after a finite number of steps. A good algorithm must be correct, must terminate, and must use resources reasonably.

When comparing two algorithms that solve the same problem, we mainly care about two kinds of resources: running time and memory usage. Running time depends on the specific computer, so we measure it by counting basic operations as a function of the input size n instead of measuring seconds.

## 1.2 Big O notation

Big O notation describes an upper bound on the growth rate of a cost function when n is large enough. We say f(n) = O(g(n)) if there exist constants c > 0 and n0 such that f(n) ≤ c·g(n) for all n ≥ n0.

Common complexity classes, in increasing order, are O(1) constant, O(log n) logarithmic, O(n) linear, O(n log n), O(n²) quadratic and O(2ⁿ) exponential. When computing complexity, we ignore constant factors and lower-order terms, for example 3n² + 5n + 7 = O(n²).

Big Omega notation describes a lower bound, while Big Theta notation describes both the upper and the lower bound at the same time. In practice we usually analyse three cases: best, average and worst.

## 1.3 Selection sort and insertion sort

Selection sort finds the smallest element in the unsorted part at each step and swaps it to the front of that part. Selection sort always performs about n²/2 comparisons, so its complexity is O(n²) in every case, but it needs at most n − 1 swaps.

Insertion sort scans from left to right and inserts each element into its correct position in the sorted part before it. Insertion sort is O(n²) in the worst case, but only O(n) when the array is almost sorted. It is a stable algorithm, which means that equal elements keep their original relative order.

## 1.4 Merge sort

Merge sort applies the divide and conquer strategy: it splits the array into two halves, sorts each half recursively, and then merges the two sorted halves. Merging two sequences with total length n takes O(n) time.

The recurrence for merge sort is T(n) = 2T(n/2) + O(n), which solves to T(n) = O(n log n) in every case. The drawback of merge sort on arrays is that it needs O(n) extra memory for the merge step. Merge sort is a stable algorithm.

## 1.5 Quicksort

Quicksort picks one element as the pivot, partitions the array so that elements smaller than the pivot are on the left and elements larger than the pivot are on the right, and then sorts the two parts recursively.

The average complexity of quicksort is O(n log n). The worst case is O(n²), which happens when the pivot is always the smallest or the largest element, for example when the first element is chosen as the pivot on an already sorted array. To reduce this risk, we can choose a random pivot or the median of three elements.

Quicksort is not stable but it sorts in place, needing only O(log n) memory for the recursion stack in the average case.

## 1.6 Heap sort

Heap sort builds a max-heap from the array in O(n), and then repeatedly swaps the root with the last element and restores the heap. Heap sort runs in O(n log n) in every case and sorts in place, but it is not stable.

Every comparison-based sorting algorithm needs at least Omega(n log n) comparisons in the worst case.
