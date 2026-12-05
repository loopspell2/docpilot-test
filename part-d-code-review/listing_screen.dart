// Flutter screen from a hostel / PG booking app that is LIVE on the Play Store.
// It shows the list of hostels a student can book.
//
// Facts about the live Firestore data (collection "listings"):
//  - About 4,000 documents. Some were created 2 years ago by an older app version.
//  - "status" values in the database are lowercase: "active", "paused", "deleted".
//  - "rating" was added 6 months ago. Older documents do not have it.
//  - "rent" is saved as a whole number by the app (4500), but the admin panel
//    sometimes saves it with decimals (4500.0).
//  - Older app versions (still installed on many phones) also read this collection.

import 'package:cloud_firestore/cloud_firestore.dart';
import 'package:flutter/material.dart';

class Listing {
  final String id;
  final String title;
  final int rent;
  final String status;
  final double rating;

  Listing({
    required this.id,
    required this.title,
    required this.rent,
    required this.status,
    required this.rating,
  });

  factory Listing.fromDoc(DocumentSnapshot doc) {
    final m = doc.data() as Map<String, dynamic>;
    return Listing(
      id: doc.id,
      title: m['title'],
      rent: m['rent'],
      status: m['status'],
      rating: m['rating'],
    );
  }
}

class ListingScreen extends StatefulWidget {
  const ListingScreen({super.key});

  @override
  State<ListingScreen> createState() => _ListingScreenState();
}

class _ListingScreenState extends State<ListingScreen> {
  List<Listing> items = [];

  @override
  void initState() {
    super.initState();
    load();
  }

  Future<void> load() async {
    final snap = await FirebaseFirestore.instance
        .collection('listings')
        .where('status', isEqualTo: 'Active')
        .get();
    setState(() {
      items = snap.docs.map(Listing.fromDoc).toList();
    });
  }

  @override
  Widget build(BuildContext context) {
    return ListView.builder(
      itemCount: items.length,
      itemBuilder: (_, i) => ListTile(
        title: Text(items[i].title),
        subtitle: Text('₹${items[i].rent} / month · ⭐ ${items[i].rating}'),
      ),
    );
  }
}
