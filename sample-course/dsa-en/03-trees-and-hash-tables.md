# Lecture 3. Binary search trees and hash tables

Course: Data Structures and Algorithms. Sample material written by the LectureLens team for demonstration purposes.

## 3.1 Binary trees

A binary tree is a tree in which every node has at most two children, called the left child and the right child. The height of a tree is the number of edges on the longest path from the root to a leaf.

There are three depth-first traversals: preorder (NLR) visits the root first, then the left subtree and the right subtree; inorder (LNR) visits the left subtree, the root and then the right subtree; postorder (LRN) visits both subtrees before the root.

## 3.2 Binary search trees

A binary search tree (BST) is a binary tree in which every key in the left subtree is smaller than the key of the node, and every key in the right subtree is larger than the key of the node. An inorder traversal of a binary search tree produces the keys in increasing order.

Search, insertion and deletion on a binary search tree take O(h), where h is the height of the tree. If the tree is balanced then h = O(log n), but if keys are inserted in increasing order the tree degenerates into a list and h = O(n).

When deleting a node with two children, we replace its key with the smallest key of the right subtree (the successor) or the largest key of the left subtree, and then delete that replacement node.

## 3.3 AVL trees

An AVL tree is a self-balancing binary search tree in which the heights of the two subtrees of every node differ by at most 1. After every insertion or deletion, an AVL tree uses single and double rotations to restore balance. As a result the height is always O(log n) and all operations take O(log n).

## 3.4 Hash tables

A hash table is a structure that stores key and value pairs and uses a hash function to map a key to an index in an array. In the average case, search, insertion and deletion on a hash table all take O(1).

A collision happens when two different keys have the same hash value. Chaining resolves collisions by storing the elements with the same index in a linked list. Open addressing looks for another empty cell in the table, for example with linear probing or quadratic probing.

The load factor is the ratio between the number of elements and the table size. When the load factor exceeds a threshold, usually 0.75, we enlarge the table and rehash all elements. In the worst case, when all keys collide, operations on a hash table take O(n).
