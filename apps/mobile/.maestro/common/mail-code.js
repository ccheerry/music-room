// Reads the confirmation code of the latest mail sent to EMAIL from Mailpit.
var found = json(
	http.get(MAILPIT_URL + '/api/v1/search?query=' + encodeURIComponent('to:' + EMAIL)).body,
);
var mail = json(http.get(MAILPIT_URL + '/api/v1/message/' + found.messages[0].ID).body);
output.code = mail.Text.match(/\b(\d{6})\b/)[1];
