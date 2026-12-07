# Lecture 2. Linked lists, stacks and queues

Course: Data Structures and Algorithms. Sample material written by the LectureLens team for demonstration purposes.

## 2.1 Arrays and linked lists

An array stores its elements contiguously in memory, so accessing the i-th element takes O(1). However, inserting or deleting in the middle of an array requires shifting the following elements, which costs O(n).

A singly linked list is a structure made of nodes, where each node holds data and a pointer to the next node. The last node has a NULL pointer. A linked list allows insertion or deletion after a known node in O(1), but accessing the i-th element requires traversing from the head, which costs O(n).

A doubly linked list is a list in which every node also has a pointer to the previous node. This lets us traverse in both directions and delete a known node in O(1), at the price of extra memory for the second pointer.

## 2.2 Stacks

A stack is a data structure that follows the LIFO principle, last in, first out. The two main operations are push, which adds an element to the top, and pop, which removes the element at the top, and both take O(1).

Stacks are used to manage recursive function calls, to check balanced parentheses, to eliminate recursion and to evaluate postfix expressions. A stack can be implemented with an array or with a singly linked list, adding and removing at the head of the list.

## 2.3 Queues

A queue is a data structure that follows the FIFO principle, first in, first out. The enqueue operation adds an element to the back of the queue, and dequeue removes the element at the front.

When a queue is implemented with an array, we usually use a circular array to reuse the cells freed at the beginning. Queues are used in breadth-first search (BFS) of graphs, process scheduling and data buffers.

A priority queue is a queue in which the element with the highest priority is always removed first. A priority queue is usually implemented with a binary heap, which allows inserting and removing elements in O(log n).

## 2.4 Choosing a structure

If the problem needs random access by index, an array is the right choice. If the problem frequently inserts and deletes at both ends or at a known position, a linked list is more efficient. A double-ended queue (deque) allows adding and removing at both ends in O(1).
