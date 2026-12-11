Add-Type -AssemblyName System.Drawing

$outDir = "D:\fauzan\project\hackathon\receiptlens\public\samples"
New-Item -ItemType Directory -Force -Path $outDir | Out-Null

function New-ReceiptPng {
    param(
        [string]$Path,
        [string[]]$Lines,
        [int]$Width = 520,
        [int]$Height = 680,
        [bool]$BlurAndCrop = $false
    )
    $bmp = New-Object System.Drawing.Bitmap($Width, $Height)
    $g = [System.Drawing.Graphics]::FromImage($bmp)
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::AntiAlias
    $g.TextRenderingHint = [System.Drawing.Text.TextRenderingHint]::AntiAliasGridFit
    $g.Clear([System.Drawing.Color]::FromArgb(250, 248, 242))

    # Subtle paper border
    $pen = New-Object System.Drawing.Pen([System.Drawing.Color]::FromArgb(215, 210, 200), 2)
    $g.DrawRectangle($pen, 12, 12, $Width - 24, $Height - 24)

    $fontTitle = New-Object System.Drawing.Font("Consolas", 16, [System.Drawing.FontStyle]::Bold)
    $fontBody = New-Object System.Drawing.Font("Consolas", 12, [System.Drawing.FontStyle]::Regular)
    $fontBold = New-Object System.Drawing.Font("Consolas", 13, [System.Drawing.FontStyle]::Bold)
    $brush = New-Object System.Drawing.SolidBrush([System.Drawing.Color]::FromArgb(30, 30, 35))

    $y = 36
    foreach ($line in $Lines) {
        if ($line.StartsWith("#")) {
            $g.DrawString($line.Substring(1), $fontTitle, $brush, 32, $y)
            $y += 34
        } elseif ($line.StartsWith("*")) {
            $g.DrawString($line.Substring(1), $fontBold, $brush, 32, $y)
            $y += 28
        } else {
            $g.DrawString($line, $fontBody, $brush, 32, $y)
            $y += 24
        }
    }

    $g.Dispose()

    if ($BlurAndCrop) {
        # Heavily downscale, crop bottom half (cutting off total/date), and upscale to simulate blurry cropped photo
        $cropH = [int]($Height * 0.55)
        $cropW = [int]($Width * 0.72)
        $cropped = New-Object System.Drawing.Bitmap($cropW, $cropH)
        $gc = [System.Drawing.Graphics]::FromImage($cropped)
        $gc.DrawImage($bmp, (New-Object System.Drawing.Rectangle(0, 0, $cropW, $cropH)), (New-Object System.Drawing.Rectangle(0, 0, $cropW, $cropH)), [System.Drawing.GraphicsUnit]::Pixel)
        $gc.Dispose()

        $tinyW = 48
        $tinyH = 52
        $tiny = New-Object System.Drawing.Bitmap($tinyW, $tinyH)
        $gt = [System.Drawing.Graphics]::FromImage($tiny)
        $gt.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::Bilinear
        $gt.DrawImage($cropped, 0, 0, $tinyW, $tinyH)
        $gt.Dispose()

        $blur = New-Object System.Drawing.Bitmap($cropW, $cropH)
        $gb = [System.Drawing.Graphics]::FromImage($blur)
        $gb.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $gb.DrawImage($tiny, 0, 0, $cropW, $cropH)
        $gb.Dispose()

        $blur.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
        $cropped.Dispose()
        $tiny.Dispose()
        $blur.Dispose()
    } else {
        $bmp.Save($Path, [System.Drawing.Imaging.ImageFormat]::Png)
    }

    $bmp.Dispose()
}

# 1. Japanese receipt (JPY)
New-ReceiptPng -Path "$outDir\01-tokyo-ramen-jp.png" -Lines @(
    "#ICHIRAN RAMEN SHIBUYA",
    "Tokyo, Shibuya-ku 1-22-7",
    "RYOUSHUUSHO (RECEIPT)",
    "--------------------------------------",
    "HIDZUKE / Date: 2025-03-14 19:42",
    "Receipt No: JP-88412",
    "--------------------------------------",
    "Tonkotsu Ramen x2        JPY  2,160",
    "Matcha Almond Pudding    JPY    440",
    "--------------------------------------",
    "Shoukei (Subtotal)       JPY  2,600",
    "Shouhizei (Tax 10%)      JPY    260",
    "======================================",
    "*GOUKEI (TOTAL)          JPY  2,860",
    "======================================",
    "Payment: IC Card (Suica)",
    "Arigatou gozaimashita!"
) -Height 560

# 3. Indonesian dinner receipt (IDR) - triggers meal cap & alcohol policy
New-ReceiptPng -Path "$outDir\03-jakarta-dinner-id.png" -Lines @(
    "#WARUNG NUSANTARA JAKARTA",
    "Jl. Senopati No. 45, Jakarta Selatan",
    "STRUK PEMBAYARAN",
    "--------------------------------------",
    "Tanggal: 21/03/2025  20:15 WIB",
    "Meja: 12   Kasir: Budi",
    "--------------------------------------",
    "2x Nasi Goreng Spesial   Rp  190,000",
    "2x Sate Ayam Madura      Rp  170,000",
    "1x Ikan Bakar Jimbaran   Rp  240,000",
    "4x Bir Bintang (Beer)    Rp  260,000",
    "2x Es Teh Manis          Rp   40,000",
    "--------------------------------------",
    "Subtotal                 Rp  900,000",
    "PB1 / Pajak Resto (10%)  Rp   90,000",
    "======================================",
    "*TOTAL BAYAR (IDR)       Rp  990,000",
    "======================================",
    "Pembayaran: QRIS",
    "Terima kasih atas kunjungan Anda!"
) -Height 620

# 4. US coffee receipt with intentional line-item total mismatch
New-ReceiptPng -Path "$outDir\04-coffee-mismatch-us.png" -Lines @(
    "#BLUE BOTTLE COFFEE",
    "66 Mint St, San Francisco, CA",
    "--------------------------------------",
    "Date: 2025-03-22  08:35 AM",
    "Order #4092",
    "--------------------------------------",
    "New Orleans Iced Coffee     $  6.50",
    "Almond Croissant            $  5.50",
    "--------------------------------------",
    "Subtotal                    $ 12.00",
    "CA Sales Tax (8.75%)        $  1.05",
    "======================================",
    "*TOTAL (USD)                $ 19.50",
    "======================================",
    "VISA **** 4821",
    "Thank you for visiting!"
) -Height 540

# 5. Blurry & cropped unreadable receipt
New-ReceiptPng -Path "$outDir\05-blurry-cropped.png" -Lines @(
    "#CORNER MART",
    "Unknown Street 99",
    "--------------------------------------",
    "Item A                      12.40",
    "Item B                       8.20",
    "Date: 2025-03-25",
    "*TOTAL: 20.60"
) -Height 460 -BlurAndCrop $true

Write-Output "Generated 4 PNG samples successfully."
