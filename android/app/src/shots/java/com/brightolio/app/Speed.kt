package com.brightolio.app

import androidx.activity.ComponentActivity
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.remember
import androidx.compose.ui.test.junit4.createAndroidComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.io.File

/**
 * The app speed check (PERF-05). Opens the main screens against the local fake API and measures, for each,
 * the time from the tap until its data has arrived and is drawn (no answer pending and the screen idle), and
 * how many API calls it made. Each screen has a budget: the check fails, and CI with it, when a screen gets
 * slower or chattier than its budget. The table goes to android/app/build/speed.md (CI puts it in the run's
 * summary).
 *
 * These are times on the build machine's Java runtime (Robolectric), not on a phone: they catch a screen that
 * starts doing too much (heavy work while drawing, extra or chained calls), which is what makes a real phone
 * slow too. The real cold start is helped by the app's own ahead-of-time profile (baseline-prof.txt).
 * Run: gradle -Pshots testDebugUnitTest --tests '*Speed*'
 */
@RunWith(RobolectricTestRunner::class)
@Config(sdk = [34], qualifiers = "w360dp-h720dp-xxhdpi")
class Speed {
    @get:Rule val rule = createAndroidComposeRule<ComponentActivity>()

    @Before fun start() = FakeApi.start()
    @After fun stop() = FakeApi.stop()

    /** A screen, how to open it, a text that shows it is there, and its budget. */
    private class Step(val name: String, val marker: String, val budgetMs: Long, val maxCalls: Int, val go: (AppState) -> Unit)

    private val steps = listOf(
        Step("Markets", "Today's movers", Speeds.SCREEN_MS, 12) { it.tab = Tab.Markets },
        Step("Activity", "Holdings", Speeds.SCREEN_MS, 8) { it.tab = Tab.Activity },
        Step("Stock page (NVDA)", "NVIDIA", Speeds.SCREEN_MS, 12) { it.open(Screen.Asset("NVDA")) },
        Step("Back to Home", "all time", Speeds.SCREEN_MS, 8) { it.back(); it.tab = Tab.Home },
    )

    /** Waits until no answer is pending and the screen is idle, and stays so for [quietMs]; returns when it settled. */
    private fun settled(from: Int, quietMs: Long = 400, maxMs: Long = 15_000): Long {
        val start = System.nanoTime()
        val end = start + maxMs * 1_000_000
        var since = 0L
        while (System.nanoTime() < end) {
            rule.waitForIdle()
            // Busy while an answer is pending, or in the first 300 ms before the screen's first call goes out.
            val busy = FakeApi.inFlight.get() > 0 || (FakeApi.log.size == from && System.nanoTime() - start < 300_000_000)
            val t = System.nanoTime()
            if (busy) since = 0L else if (since == 0L) since = if (FakeApi.log.size == from) start else t else if (t - since > quietMs * 1_000_000) return since
            Thread.sleep(10)
        }
        return System.nanoTime()
    }

    private fun calls(from: Int) = synchronized(FakeApi.log) { FakeApi.log.drop(from).filter { it != "/alpaca/stream" } }

    @Test fun mainScreensOpenWithinBudget() {
        val prefs = Prefs.of(RuntimeEnvironment.getApplication()).apply { welcomed = true; guided = true; account = "paper"; hideAmounts = false; watchSynced = true }
        lateinit var app: AppState
        val rows = mutableListOf<Speeds.Row>()

        // Home, first: a returning member's start (the one-time watchlist copy of a new install is left out); it also
        // loads the app's code for the first time on this runtime.
        var from = FakeApi.log.size
        var t0 = System.nanoTime()
        rule.setContent {
            BrightolioTheme(ThemeMode.Dark) {
                app = remember { AppState(prefs, JSONObject().put("email", "you@example.com").put("plan", "pro"), {}, {}) }
                CompositionLocalProvider(LocalApp provides app) { MainShell(app) }
            }
        }
        var t1 = settled(from)
        rows += Speeds.Row("Home (first start)", (t1 - t0) / 1_000_000, Speeds.FIRST_MS, calls(from).size, 12, ok(rule, "all time"), calls(from))

        for (s in steps) {
            from = FakeApi.log.size
            t0 = System.nanoTime()
            rule.runOnIdle { s.go(app) }
            t1 = settled(from)
            rows += Speeds.Row(s.name, (t1 - t0) / 1_000_000, s.budgetMs, calls(from).size, s.maxCalls, ok(rule, s.marker), calls(from))
        }

        val table = Speeds.table(rows)
        println(table)
        File(System.getProperty("user.dir")).let { if (File(it, "app").exists()) File(it, "app") else it }.resolve("build/speed.md").apply { parentFile.mkdirs() }.writeText(table)
        val over = rows.filter { !it.ok }
        assertTrue("Over the speed budget:\n" + over.joinToString("\n") { "${it.name}: ${it.ms} ms (budget ${it.budgetMs}), ${it.calls} calls (budget ${it.maxCalls}), shown: ${it.shown}" }, over.isEmpty())
    }

    private fun ok(rule: androidx.compose.ui.test.junit4.AndroidComposeTestRule<*, *>, text: String) =
        rule.onAllNodesWithText(text, substring = true).fetchSemanticsNodes().isNotEmpty()
}

/** The budgets and the report (plain functions, so the logic is tested without a screen). */
object Speeds {
    /** A screen opened from inside the app: data in and drawn. */
    const val SCREEN_MS = 1000L
    /** The first screen, which also loads the app's code on the test machine. */
    const val FIRST_MS = 6000L

    data class Row(val name: String, val ms: Long, val budgetMs: Long, val calls: Int, val maxCalls: Int, val shown: Boolean, val paths: List<String> = emptyList()) {
        val ok: Boolean get() = shown && ms <= budgetMs && calls <= maxCalls
    }

    fun table(rows: List<Row>): String = buildString {
        appendLine("### App speed check")
        appendLine()
        appendLine("| Screen | Time | Budget | API calls | Budget | Result |")
        appendLine("| --- | ---: | ---: | ---: | ---: | --- |")
        rows.forEach { r -> appendLine("| ${r.name} | ${r.ms} ms | ${r.budgetMs} ms | ${r.calls} | ${r.maxCalls} | ${if (r.ok) "ok" else if (!r.shown) "not shown" else "over"} |") }
        appendLine()
        rows.filter { it.paths.isNotEmpty() }.forEach { r -> appendLine("- ${r.name}: ${r.paths.groupingBy { it }.eachCount().entries.joinToString(", ") { (p, n) -> if (n > 1) "$p ×$n" else p }}") }
        appendLine()
        appendLine("Measured on the build machine's Java runtime against a local fake API (no network delay): a check that screens don't start doing more work, not a phone's real times.")
    }
}
