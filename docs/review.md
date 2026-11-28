# Local review checklist

1. In Explore, enter Goa and select a one-guest stay. Open Palm House Goa and compare the Signature room with the Terrace suite.
2. Sign in as Traveler. Select a room, check the hold expiry and checkout total, and select Simulate payment.
3. In My trips, verify the itinerary and cancel the booking. The sandbox refund becomes visible.
4. Return to the same room and choose Simulate decline. Verify available inventory and confirm that no new trip appears.
5. Switch to Property manager and open Staff portal. Pause a room, inspect the catalogue, then restore availability.
6. For the capstone concurrency check, run the API tests with a disposable database. The overlapping-holds test expects exactly one successful hold and a 409 for the other.
7. Review the local Git history, PDF and evidence. The remote repository, branch protection, reviewed pull request, release tag publication and hosted CI/CD run are pending project-owner approval and repository access.

The public deployment still requires an approved host, domain and provider credentials. Use the deployment and recovery notes in operations.md. For assignment evaluation, use the checked local demo and the PDF's assessment matrix to distinguish submitted evidence from pending requirements.
