Add-Type -AssemblyName System.Drawing

$outputDirectory = Join-Path $PSScriptRoot '..\public\assets'
$outputDirectory = [System.IO.Path]::GetFullPath($outputDirectory)
$logoPath = [System.IO.Path]::GetFullPath((Join-Path $outputDirectory '..\capture-assets\logo.png'))
$cream = [System.Drawing.ColorTranslator]::FromHtml('#f4f0e8')
$logo = [System.Drawing.Image]::FromFile($logoPath)
# Crop the original O glyph and its central staff from the official Tarot Ori logo.
$logoCrop = [System.Drawing.Rectangle]::new(540, 0, 136, 149)

foreach ($size in @(180, 192, 512)) {
    $bitmap = [System.Drawing.Bitmap]::new($size, $size)
    $graphics = [System.Drawing.Graphics]::FromImage($bitmap)
    $graphics.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $graphics.Clear($cream)
    $destinationHeight = [single]($size * 0.84)
    $destinationWidth = [single]($destinationHeight * $logoCrop.Width / $logoCrop.Height)
    $destinationX = [single](($size - $destinationWidth) / 2)
    $destinationY = [single](($size - $destinationHeight) / 2)
    $destination = [System.Drawing.RectangleF]::new($destinationX, $destinationY, $destinationWidth, $destinationHeight)
    $graphics.DrawImage($logo, $destination, $logoCrop, [System.Drawing.GraphicsUnit]::Pixel)
    $bitmap.Save((Join-Path $outputDirectory "pwa-icon-$size.png"), [System.Drawing.Imaging.ImageFormat]::Png)
    $graphics.Dispose()
    $bitmap.Dispose()
}

$logo.Dispose()
