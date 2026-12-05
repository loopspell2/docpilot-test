// Part of an Android app that helps a bike-taxi driver decide which ride
// offers to accept. The driver sets their rules (minimum fare, how far the
// pickup can be, minimum earning per km). An Accessibility Service reads the
// offer card shown by the ride app and taps "Accept" if the rules match.
//
// Offer card text examples (as read from the screen):
//   fare:   "₹85", "₹ 85.50", "₹1,250"
//   pickup: "850 m", "1.2 km"
//   drop:   "6.4 km", "12 km"

package com.example.ridehelper

import android.accessibilityservice.AccessibilityService
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

object RideRules {

    data class Offer(val fareText: String, val pickupText: String, val dropText: String)

    data class Rules(val minFare: Int, val maxPickupKm: Double, val minRatePerKm: Double)

    fun parseAmount(text: String): Int {
        val digits = text.replace("₹", "").trim().split(",")[0]
        return digits.toDoubleOrNull()?.toInt() ?: 0
    }

    fun parseKm(text: String): Double {
        val t = text.lowercase().trim()
        return if (t.endsWith("km")) {
            t.removeSuffix("km").trim().toDouble()
        } else {
            t.removeSuffix("m").trim().toDouble() / 100
        }
    }

    fun shouldAccept(offer: Offer, rules: Rules): Boolean {
        val fare = parseAmount(offer.fareText)
        val pickup = parseKm(offer.pickupText)
        val drop = parseKm(offer.dropText)
        val ratePerKm = fare / drop
        return fare >= rules.minFare &&
            pickup <= rules.maxPickupKm &&
            ratePerKm >= rules.minRatePerKm
    }
}

class AcceptService : AccessibilityService() {

    private var currentRules = RideRules.Rules(minFare = 60, maxPickupKm = 2.0, minRatePerKm = 10.0)

    override fun onAccessibilityEvent(event: AccessibilityEvent) {
        val root = rootInActiveWindow
        val acceptButtons = root.findAccessibilityNodeInfosByText("Accept")
        if (acceptButtons.isNotEmpty()) {
            val offer = readOffer(root)
            if (RideRules.shouldAccept(offer, currentRules)) {
                acceptButtons[0].performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
        }
    }

    private fun readOffer(root: AccessibilityNodeInfo): RideRules.Offer {
        fun textOf(id: String) =
            root.findAccessibilityNodeInfosByViewId(id).firstOrNull()?.text?.toString() ?: ""
        return RideRules.Offer(
            fareText = textOf("com.rideapp:id/fare"),
            pickupText = textOf("com.rideapp:id/pickup_distance"),
            dropText = textOf("com.rideapp:id/drop_distance"),
        )
    }

    override fun onInterrupt() {}
}
