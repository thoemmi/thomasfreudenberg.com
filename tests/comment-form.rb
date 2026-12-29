require 'nokogiri'
require 'yaml'
require 'date'
require 'time'
require 'json'

def check(condition, message)
  raise message unless condition
end

paths = Dir.glob('_site/archive/**/index.html')
forms = 0
comments_seen = 0
generic_avatars = 0
rendered_slugs = []
avatar_urls = []
config = YAML.load_file('_config.yml')
check(config.dig('comments', 'provider') == 'custom', 'Custom comments provider is not enabled')
check(!config.fetch('comments').key?('staticman'), 'Obsolete Staticman configuration remains')
check(!config.key?('reCaptcha'), 'Obsolete reCAPTCHA configuration remains')
check(!File.exist?('staticman.yml'), 'Obsolete staticman.yml remains')
site_key = ENV.fetch('TURNSTILE_SITE_KEY', config.dig('turnstile', 'site_key').to_s)
test_site_keys = %w[1x00000000000000000000AA 2x00000000000000000000AB 1x00000000000000000000BB 2x00000000000000000000BB 3x00000000000000000000FF]
check(!test_site_keys.include?(site_key), 'Default build must not use a test site key')

paths.each do |path|
  page = Nokogiri::HTML(File.read(path))
  form = page.at_css('#comment-worker-form')
  next unless form

  forms += 1
  comments = page.css('.js-comment')
  dates = comments.map do |comment|
    time = comment.at_css('time[datetime]')
    check(time, "Missing comment date: #{path}")
    Time.iso8601(time['datetime'])
  end
  check(dates == dates.sort, "Comments are not chronological: #{path}")
  comments.each do |comment|
    image = comment.at_css('.comment__avatar')
    src = image && image['src'].to_s
    check(src && src.match?(/\A\/avatars\/(?:default|[0-9a-f]{32}|[0-9a-f]{64})\z/), "Unexpected comment avatar: #{path}")
    generic_avatars += 1 if src == '/avatars/default'
    avatar_urls << src
    message = comment.at_css('[itemprop="text"]')
    check(message, "Missing comment message: #{path}")
    check(!message.at_css('script, iframe, object, embed, svg, math'), "Unsafe comment element: #{path}")
    check(comment.css('*').none? { |node| node.attribute_nodes.any? { |attribute| attribute.name.downcase.start_with?('on') } }, "Unsafe comment attribute: #{path}")
    check(message.css('a[href]').length <= 5, "Too many comment links: #{path}")
    check(!message.at_css('img'), "Unexpected comment image: #{path}")
    comments_seen += 1
  end
  check(!page.at_css('img[src*="gravatar.com"], link[href*="gravatar.com"]'), "Direct Gravatar resource remains: #{path}")
  check(form['method'] == 'post' && form['action'] == '/api/comments', "Incorrect form action: #{path}")
  check(form.ancestors.any? { |ancestor| ancestor['id'] == 'static-comments' }, "Form is not in the custom comments provider wrapper: #{path}")
  publication_notice = form.at_css('#comment-publication-notice')
  check(publication_notice && !publication_notice['hidden'], "Missing visible publication notice: #{path}")
  check(form['aria-describedby'].to_s.split.include?(publication_notice['id']), "Publication notice is not associated with the form: #{path}")
  publication_text = publication_notice.text.gsub(/\s+/, ' ').strip
  check(publication_text.include?('publicly visible on GitHub before approval, even if your comment is rejected'), "Missing pre-approval/rejected-comment disclosure: #{path}")
  check(publication_text.include?('Only approved comments appear on the blog.'), "Missing blog moderation distinction: #{path}")
  check(publication_text.include?('email hash'), "Public email hash is not disclosed: #{path}")
  check(publication_notice.at_css('a[href="https://github.com/thoemmi/thomasfreudenberg.com"]'), "Missing public repository link: #{path}")
  check(publication_notice.at_css('a[href="/privacy/"]'), "Missing privacy statement link: #{path}")
  check(form.element_children.first == publication_notice, "Publication notice must precede the input fields: #{path}")
  check(!page.at_css('#new_comment'), "Old Staticman submit handler still matches: #{path}")
  check(form.at_css('textarea[name="message"][required][maxlength="10000"]'), "Missing message field: #{path}")
  check(form.at_css('input[name="name"][required][maxlength="80"]'), "Missing name field: #{path}")
  email = form.at_css('input[name="email"][type="email"]')
  check(email && !email['required'], "Email must be optional: #{path}")
  check(form.at_css('input[name="url"][type="url"][maxlength="2048"]'), "Missing website field: #{path}")
  slug = form.at_css('input[name="slug"][type="hidden"]')
  check(slug && !slug['value'].to_s.empty?, "Missing article slug: #{path}")
  rendered_slugs << slug['value']
  check(form.at_css('#comment-worker-notice[role="status"][aria-live="polite"]'), "Missing notice: #{path}")
  check(!form.at_css('.g-recaptcha'), "Obsolete reCAPTCHA widget: #{path}")
  check(!page.at_css('script[src*="google.com/recaptcha/"]'), "Obsolete reCAPTCHA script: #{path}")
  widget_keys = form.css('#comment-turnstile').map { |widget| widget['data-sitekey'] }
  check(widget_keys == (site_key.empty? ? [] : [site_key]), "Unexpected Turnstile widget or site key: #{path}")
  check(!form.at_css('.cf-turnstile'), "Turnstile must not render implicitly: #{path}")
  check(!page.at_css('script[src*="challenges.cloudflare.com"], link[href*="challenges.cloudflare.com"]'), "Turnstile must not contact Cloudflare on page load: #{path}")
  check(form.at_css('noscript')&.text&.include?('requires JavaScript'), "Missing no-JavaScript explanation: #{path}")
  scripts = page.css('script[src="/assets/js/comment-form.js"][defer]')
  check(scripts.length == 1, "Expected exactly one deferred form script: #{path}")
  legacy_submit_handler = page.css('script').any? do |script|
    script.text.match?(/\#new_comment['"]?\s*\)\.submit\s*\(/)
  end
  check(!legacy_submit_handler, "Old Staticman submit script is still present: #{path}")
  check(!page.at_css('script[src*="staticman"]'), "Staticman script is still included: #{path}")
end
check(forms >= 231, "Existing article comment forms missing: #{forms}")
allowed_slugs = JSON.parse(File.read('_site/assets/comment-slugs.json'))
check(allowed_slugs.sort == rendered_slugs.sort, 'Comment slug list differs from article forms')
check(allowed_slugs.uniq.length == allowed_slugs.length, 'Comment slugs must be unique')
check(comments_seen >= 477, "Existing rendered comments missing: #{comments_seen}")
check(generic_avatars >= 402, "Expected generic avatars missing: #{generic_avatars}")
expected_avatars = Dir.glob('_data/comments/**/*.yml').map do |path|
  record = YAML.safe_load_file(path, permitted_classes: [Date, Time, Symbol], aliases: false)
  hash = record['email'].to_s
  '/avatars/' + (hash.match?(/\A(?:[0-9a-f]{32}|[0-9a-f]{64})\z/) ? hash : 'default')
end
check(avatar_urls.sort == expected_avatars.sort, 'Avatar hashes/defaults differ from the unchanged comment records')
privacy = Nokogiri::HTML(File.read('_site/privacy/index.html'))
privacy_text = privacy.at_css('.page__content').text.gsub(/\s+/, ' ').strip
draft = privacy.at_css('.page__content blockquote')&.text.to_s
check(draft.include?('not approved for publication') && draft.include?('live blog can still load Gravatar directly'),
      'Distinguish the planned avatar proxy from the live site until cutover approval')
check(privacy_text.include?('Reading an article or typing a draft does not load Cloudflare Turnstile') &&
      privacy_text.include?('improve bot detection'), 'Explain when Turnstile runs and its separate use of signals')
check(privacy_text.include?('failed step, a predefined error category') && privacy_text.include?('upstream HTTP status'), 'Privacy statement must identify the diagnostic fields')
check(privacy_text.include?('automatic per-request logs and external exports are disabled'), 'Privacy statement must distinguish traces from request logging')
check(privacy_text.include?('every Worker invocation') && privacy_text.include?('including successful requests'), 'Privacy statement must disclose full tracing')
check(privacy_text.include?('Query strings are removed') && privacy_text.include?('email hash or a comment submission ID'), 'Privacy statement must explain what remains in trace paths')
check(privacy_text.include?('These details are public on GitHub before the comment is approved for display in the blog.'), 'Privacy statement must disclose public GitHub submissions before approval')
check(privacy_text.include?('Only approved comments appear in the blog.'), 'Privacy statement must distinguish blog approval from GitHub visibility')
check(privacy_text.include?('Rejecting a comment or closing its pull request does not make the GitHub submission private.'), 'Privacy statement must disclose visibility of rejected/closed submissions')
check(privacy.at_css('.page__content a[href="https://github.com/thoemmi/thomasfreudenberg.com"]'), 'Privacy statement must link to the public repository')
image_page = Nokogiri::HTML(File.read('_site/archive/2003/09/08/images-relative-vs-absolute/index.html'))
image_comment = image_page.css('.js-comment').find { |comment| comment.at_css('.comment__author')&.text&.include?('marco p') }
expected_image_example = '<img alt="Cool" src="/files/archive/smiley_cool.gif" border="0" />'
check(image_comment&.at_css('[itemprop="text"] code')&.text == expected_image_example, 'Historical image example was not preserved as literal code')
latest = Nokogiri::HTML(File.read('_site/archive/2019/01/28/async-await-in-desktop-applications/index.html'))
authors = latest.css('.js-comment .comment__author').map(&:text).join(' ')
check(authors.include?('Chris Weinert') && authors.include?('Swat'), 'Existing comments missing from latest article')
example = Nokogiri::HTML(File.read('_site/archive/2017/02/11/encrypting-values-when-serializing-with-json-net/index.html'))
first_date = example.at_css('#comment1 time[datetime]')
check(first_date && Time.iso8601(first_date['datetime']) == Time.iso8601('2018-06-28T23:11:30+02:00'),
      'Oldest imported comment should appear first')
ties = Nokogiri::HTML(File.read('_site/archive/2005/01/19/add-rel-nofollow-to-text-comments/index.html'))
expected_ties = Dir.glob('_data/comments/add-rel-nofollow-to-text-comments/*.yml').sort.map do |path|
  YAML.safe_load_file(path, permitted_classes: [Date, Time, Symbol], aliases: false).fetch('name').to_s.strip
end
actual_ties = ties.css('.js-comment .comment__author').map { |node| node.text.strip }
check(actual_ties == expected_ties, 'Equal timestamps should retain filename order')
xml_path = '_data/comments/dont-copy-my-referenced-assemblies/comment-1661370275621.yml'
xml_source = YAML.safe_load_file(xml_path, permitted_classes: [Time, Date], aliases: false).fetch('message')
expected_xml = xml_source[/<Target Name="ClearReferenceCopyLocalPaths".*?<\/Target>/m].gsub("\r\n", "\n")
xml_page = Nokogiri::HTML(File.read('_site/archive/2012/11/21/dont-copy-my-referenced-assemblies/index.html'))
xml_comment = xml_page.css('.js-comment').find { |comment| comment.at_css('.comment__author')&.text&.include?('Matt Davis') && comment.text.include?('In case others land here') }
check(xml_comment&.at_css('[itemprop="text"] pre code')&.text == expected_xml, 'Historical XML example was not preserved as literal code')
check(!xml_comment.at_css('target, copy, itemgroup, referencecopylocalpaths'), 'Historical XML became active markup')
exec_page = Nokogiri::HTML(File.read('_site/archive/2006/08/21/mixing-c-and-vb-net-in-one-assembly/index.html'))
exec_comment = exec_page.css('.js-comment').find { |comment| comment.text.include?('The command of tag') }
check(exec_comment&.at_css('[itemprop="text"]')&.text&.include?('The command of tag <exec> not found.'), 'Historical exec tag was not preserved as literal text')
check(!exec_comment.at_css('exec'), 'Historical exec tag became markup')
check(privacy_text.include?('loaded through this website') && privacy_text.include?('Cloudflare Worker at'), 'Privacy statement must describe the avatar proxy')
puts "Comment form markup passed: #{forms} articles; #{comments_seen} comments use proxied Gravatar (#{generic_avatars} generic)."
