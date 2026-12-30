<ul>
<?php foreach (explode(',', getenv('ITEMS')) as $item): ?>
  <li><?= htmlspecialchars(trim($item)) ?></li>
<?php endforeach; ?>
</ul>
