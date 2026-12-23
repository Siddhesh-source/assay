// @assay/alerts: where an org's Slack alerts go, what they say and how they are delivered (decision 0010).
export { ChannelInput, deliver, failConnection, getSlackChannel, removeSlackChannel, saveSlackChannel, type AlertDeps, type Delivery, type SlackChannel } from "./channel";
export { localClock } from "./clock";
export { chainHeadMessage, connectedMessage, digestMessage, driftMessage, reportRequestMessage, type AlertFinding } from "./messages";
export { postToSlack, SlackRejected, SlackWebhookUrl } from "./slack";
