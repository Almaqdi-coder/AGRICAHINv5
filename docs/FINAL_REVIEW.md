# Final presentation checklist

## Before a session

1. Open the project workspace and start the saved chain and frontend using the root README.
2. Open the website and refresh records. Check the active registry/version in connection details.
3. Select the correct registered MetaMask account for the role being demonstrated.
4. Prepare your intended batch or package seal. Use a real test record you created; the homepage does not invent sample statistics.
5. Keep personal credentials and the `.env` file off screen. There is no need to show a private key.

## A clear website walkthrough

- **Homepage:** explain coffee, honey and dates; select the organisation-packed or producer-packed journey. The organisation-packed order follows V3 or V4 as indicated by the connected registry.
- **Producer:** show the product details, exact quantity and package plan. Explain supplier inputs or the no-external-input declaration.
- **Certifier:** show the compliance evidence and certificate status. In V4, distinguish preliminary approval from the final certificate.
- **Packager:** show the producer-selected quantities and generated seals. Only record receipt, packing or release after physically checking the relevant goods.
- **Transporter and retailer:** demonstrate one assigned package and its observed seal, with recorded condition and receipt checks.
- **Consumer:** enter the seal or open its QR preview. Show the linked origin, certificate and individual delivery history.
- **Blockchain explorer:** inspect the confirmed transaction and its block. All products share the chain; each package has its own traceable records.

The **Quick guide** in each workspace is a reminder, not a substitute for inspecting goods. Empty states mean that no matching loaded record is available for that selection or role; use Refresh records after other participants act.

## Keep claims accurate

- The local blockchain is persistent, but it is still a development network.
- The contract records signed declarations. It does not prove physical quality by itself.
- Current smart contracts enforce total package quantity and unique seals. Producer-selected size distribution is checked by the website; see PRODUCER_PACKAGING.md for the limitation.
- Shipment conditions are manually recorded observations while no sensor gateway is connected.
- Illustrative farm/product images are not evidence for a particular batch. Producer-uploaded photos are labelled separately.
- A localhost QR cannot be opened from a separate phone without a reachable deployment.

## Workspace housekeeping

The final polish update hides generated dependencies, test output images and dated backups from the default VS Code view. It does not delete source, tests, backups, chain records or signed plans. Do not manually delete versioned contracts: earlier registry references may still depend on their interfaces.

Stop with Ctrl+C after the session and use the normal startup commands next time. Create and retain backups before future contract migrations.
