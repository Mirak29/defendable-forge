# Try Defendable in Bitbucket Cloud

Defendable asks a developer about their changes before review. The developer gets private feedback and can choose what to share. Recurring questions can help a team decide what to teach or document.

## Install

1. As a Bitbucket Cloud workspace admin, open the Forge installation link supplied with the submission. Choose **Bitbucket** and a **shared team workspace**. Personal workspaces do not support Forge apps.
2. Review the requested repository and pull request read permissions and app storage. Confirm installation. Open any repository you can read in that workspace. Refresh the repository page if it was already open.
3. In the repository sidebar, open **Apps → Defendable**. Expand the sidebar if collapsed. Allow access if prompted.

No API key, microphone, Jira or Confluence configuration is required. Each account can start 5 reflections and get 10 sample AI answers per UTC day, within 50 and 100 per installation. A reflection already started always finishes.

## First minute

1. Choose **Try a sample PR → Show what happens**. This guided example works without AI. The code checks the event ID before shipping. Why could one payment still trigger two shipments?
2. Move **Adjust failed attempts** from five to three. The waits drop from 15.5 to 3.5 seconds. The payment provider retries at five seconds. The event ID is only recorded after shipping succeeds.
3. To try live Forge AI, choose **Back to question**, type a thought such as “Does checking the event ID stop every duplicate?” and choose **Get private AI feedback**. Only this option sends your sample answer to Forge AI. If unavailable, the timeline and workshop still work.
4. Choose **See how the team learns → Prepare a 20-min talk**. Edit the outline. The team data is fictional and nothing is published. Exit via **Back to repository** at the bottom. Defendable saves no sample reflection or contribution.

## Test your own code

Open a pull request **you authored** with a text change in a test repository. In **Overview**, expand **Defendable: explore your changes**. This uses Forge AI to read the diff and relevant repository context. Choose **Explore by typing**, answer in your own words, then select **Continue → Finish for now**. Review the private findings against the code.

**Preview badge** shows what reviewers could see if you opt in. Sharing and contributing to team trends are separate choices. Neither is required. On someone else’s PR, you can see any shared badge and try the sample. Real trends require at least five contributors and twelve discussions on the same topic.
