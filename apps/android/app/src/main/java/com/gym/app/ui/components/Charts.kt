package com.gym.app.ui.components

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import com.gym.app.data.StatsMath
import kotlin.math.roundToInt

// One hue (the accent) for every chart; text stays in text colors; hairline grids.

val UpColor = Color(0xFF30A46C)
val DownColor = Color(0xFFE5484D)

/** "▲ 12%" / "▼ 4%" / "new", colored by direction with the arrow as a second cue. */
@Composable
fun Delta(pct: Int?, isNew: Boolean = false, suffix: String = "%") {
    val (text, color) = when {
        pct == null -> (if (isNew) "▲ new" else "• same") to MaterialTheme.colorScheme.onSurfaceVariant
        pct > 0 -> "▲ $pct$suffix" to UpColor
        pct < 0 -> "▼ ${-pct}$suffix" to DownColor
        else -> "• 0$suffix" to MaterialTheme.colorScheme.onSurfaceVariant
    }
    Text(text, style = MaterialTheme.typography.labelMedium, color = color, fontWeight = FontWeight.SemiBold)
}

/** Small muted trend line with the latest point in the accent. */
@Composable
fun Sparkline(values: List<Double>, modifier: Modifier = Modifier.size(width = 64.dp, height = 22.dp)) {
    if (values.size < 2) return
    val line = MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.55f)
    val accent = MaterialTheme.colorScheme.primary
    Canvas(modifier) {
        val lo = values.min(); val hi = values.max(); val span = (hi - lo).takeIf { it > 0 } ?: 1.0
        val pad = 3.dp.toPx()
        val x = { i: Int -> pad + i * (size.width - pad * 2) / (values.size - 1) }
        val y = { v: Double -> (pad + (1 - (v - lo) / span) * (size.height - pad * 2)).toFloat() }
        val p = Path()
        values.forEachIndexed { i, v -> if (i == 0) p.moveTo(x(i), y(v)) else p.lineTo(x(i), y(v)) }
        drawPath(p, line, style = Stroke(1.5.dp.toPx()))
        drawCircle(accent, 2.5.dp.toPx(), Offset(x(values.lastIndex), y(values.last())))
    }
}

data class Bar(val label: String, val value: Double, val display: String)

/** Weekly columns. Tap a column to read it; the latest is highlighted and read out by default. */
@Composable
fun ColumnChart(bars: List<Bar>, title: String, height: Int = 160) {
    if (bars.isEmpty()) return
    var selected by remember(bars) { mutableStateOf(bars.lastIndex) }
    val accent = MaterialTheme.colorScheme.primary
    val muted = lerp(accent, MaterialTheme.colorScheme.surface, 0.45f)
    val grid = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)
    val top = StatsMath.niceMax(bars.maxOf { it.value })
    val sel = bars[selected.coerceIn(0, bars.lastIndex)]
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text(sel.display, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text("week of ${sel.label}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(bottom = 3.dp))
        }
        Canvas(
            Modifier.fillMaxWidth().height(height.dp)
                .semantics { contentDescription = "$title: " + bars.joinToString { "${it.label} ${it.display}" } }
                .pointerInput(bars) { detectTapGestures { o -> selected = (o.x / (size.width / bars.size.toFloat())).toInt().coerceIn(0, bars.lastIndex) } },
        ) {
            listOf(0.0, 0.5, 1.0).forEach { f ->
                val yy = (size.height * (1 - f)).toFloat()
                drawLine(grid, Offset(0f, yy), Offset(size.width, yy), 1f)
            }
            val slot = size.width / bars.size
            val w = minOf(slot * 0.62f, 24.dp.toPx())
            val r = minOf(4.dp.toPx(), w / 2)
            bars.forEachIndexed { i, b ->
                val h = (b.value / top * size.height).toFloat()
                if (h <= 0f) return@forEachIndexed
                val left = slot * i + (slot - w) / 2
                val color = if (i == selected) accent else muted
                // Rounded top, square base on the baseline.
                drawRoundRect(color, Offset(left, size.height - h), Size(w, h), CornerRadius(r, r))
                if (h > r) drawRect(color, Offset(left, size.height - minOf(h, r * 2) + r), Size(w, minOf(h, r * 2) - r))
            }
        }
        Row {
            Text(bars.first().label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
            Text("max ${StatsMath.compact(top)}", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
            Text(bars.last().label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

data class LinePoint(val label: String, val value: Double)

/** Line with a soft area and a draggable crosshair; the readout above shows the touched point. */
@Composable
fun LineChart(points: List<LinePoint>, unit: String, title: String, height: Int = 150) {
    if (points.size < 2) {
        Text("Log on two different days to see a chart.", style = MaterialTheme.typography.bodySmall)
        return
    }
    var at by remember(points) { mutableStateOf(points.lastIndex) }
    val accent = MaterialTheme.colorScheme.primary
    val grid = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)
    val cross = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.35f)
    val surface = MaterialTheme.colorScheme.surface
    val lo = points.minOf { it.value } - 0.5
    val hi = points.maxOf { it.value } + 0.5
    val p = points[at.coerceIn(0, points.lastIndex)]
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Row(verticalAlignment = Alignment.Bottom, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Text("${fmtKg(p.value)} $unit", style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold)
            Text(p.label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Canvas(
            Modifier.fillMaxWidth().height(height.dp)
                .semantics { contentDescription = "$title: ${fmtKg(points.first().value)} to ${fmtKg(points.last().value)} $unit" }
                .pointerInput(points) {
                    val pick = { x: Float -> at = (x / size.width * points.lastIndex).roundToInt().coerceIn(0, points.lastIndex) }
                    detectTapGestures { pick(it.x) }
                }
                .pointerInput(points) {
                    detectHorizontalDragGestures { change, _ -> at = (change.position.x / size.width * points.lastIndex).roundToInt().coerceIn(0, points.lastIndex) }
                },
        ) {
            val x = { i: Int -> i * size.width / points.lastIndex }
            val y = { v: Double -> ((1 - (v - lo) / (hi - lo)) * size.height).toFloat() }
            listOf(0f, 0.5f, 1f).forEach { f -> drawLine(grid, Offset(0f, size.height * f), Offset(size.width, size.height * f), 1f) }
            val line = Path()
            points.forEachIndexed { i, pt -> if (i == 0) line.moveTo(x(i), y(pt.value)) else line.lineTo(x(i), y(pt.value)) }
            val area = Path().apply { addPath(line); lineTo(size.width, size.height); lineTo(0f, size.height); close() }
            drawPath(area, accent.copy(alpha = 0.1f))
            drawPath(line, accent, style = Stroke(2.dp.toPx()))
            val cx = x(at.coerceIn(0, points.lastIndex))
            drawLine(cross, Offset(cx, 0f), Offset(cx, size.height), 1f)
            drawCircle(surface, 6.dp.toPx(), Offset(cx, y(p.value)))
            drawCircle(accent, 4.dp.toPx(), Offset(cx, y(p.value)))
        }
        Row {
            Text(points.first().label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.weight(1f))
            Text(points.last().label, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

data class HeatCell(val level: Int, val restDay: Boolean)

/** Days as a grid: one column per week, Sunday at the top. Rest days are dashed outlines. */
@Composable
fun ActivityHeatmap(days: List<HeatCell>, firstDayOfWeek: Int, description: String) {
    val accent = MaterialTheme.colorScheme.primary
    // Cards sit on surfaceContainerHighest; tint it so empty days still read as cells.
    val empty = lerp(MaterialTheme.colorScheme.surfaceContainerHighest, MaterialTheme.colorScheme.onSurface, 0.09f)
    val restLine = MaterialTheme.colorScheme.onSurface.copy(alpha = 0.25f)
    val levels = listOf(empty, lerp(empty, accent, 0.3f), lerp(empty, accent, 0.52f), lerp(empty, accent, 0.76f), accent)
    val cells = List(firstDayOfWeek) { null } + days
    val weeks = (cells.size + 6) / 7
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
      BoxWithConstraints(Modifier.fillMaxWidth()) {
        val gapDp = 3.dp
        // Cells fill the width, up to 26dp, so 4 weeks on Home and 26 weeks on Progress both look right.
        val cellDp = minOf((maxWidth - gapDp * (weeks - 1)) / weeks, 26.dp)
        Canvas(Modifier.fillMaxWidth().height(cellDp * 7 + gapDp * 6).semantics { contentDescription = description }) {
            val gap = gapDp.toPx()
            val cell = cellDp.toPx()
            val r = CornerRadius(cell * 0.22f)
            cells.forEachIndexed { i, c ->
                if (c == null) return@forEachIndexed
                val o = Offset((i / 7) * (cell + gap), (i % 7) * (cell + gap))
                if (c.level == 0 && c.restDay) {
                    drawRoundRect(restLine, o, Size(cell, cell), r, style = Stroke(1.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(4f, 4f))))
                } else {
                    drawRoundRect(levels[c.level.coerceIn(0, 4)], o, Size(cell, cell), r)
                }
            }
        }
      }
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text("Less", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            levels.forEach { Box(Modifier.size(10.dp).background(it, RoundedCornerShape(2.dp))) }
            Text("More", style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** One labelled horizontal meter, for the muscle split. */
@Composable
fun MeterRow(label: @Composable () -> Unit, fraction: Float, value: String) {
    val accent = MaterialTheme.colorScheme.primary
    val track = lerp(MaterialTheme.colorScheme.surfaceVariant, accent, 0.12f)
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.weight(1f)) { label() }
            Text(value, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Canvas(Modifier.fillMaxWidth().height(8.dp)) {
            val r = CornerRadius(size.height / 2)
            drawRoundRect(track, cornerRadius = r)
            drawRoundRect(accent, size = Size(size.width * fraction.coerceIn(0f, 1f), size.height), cornerRadius = r)
        }
    }
}

