import androidx.compose.ui.graphics.RectangleShape

Box(
    Modifier.drawBackdrop(
        backdrop = backdrop,
        shape = { RectangleShape },
        effects = {
            blur(4f.dp.toPx())
            lens(16f.dp.toPx(), 32f.dp.toPx())
        }
    )
)
